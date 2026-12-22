import assert from 'node:assert/strict';
import { PermissionFlagsBits, type Guild } from 'discord.js';
import { db, getProtectionConfig } from '../server/db.ts';
import {
  applyAntiNukePunishment,
  canConsumeRestoreSlot,
  detectDangerousPermissionsAdded,
  evaluateActorTrust,
  evaluateMessageSpam,
  getAntiNukePolicy,
  listAntiNukeEvents,
  recordAdminAbuseHit,
  recordAntiNukeEvent,
  recordSlidingHit,
  resetAntiNukeTrackers,
  updateAntiNukeEventStatus,
  updateAntiNukePolicy,
} from '../server/antiNukeEngine.ts';

const TEST_GUILD_A = '999000000000000111';
const TEST_GUILD_B = '999000000000000222';
const OWNER_ID = '100000000000000001';
const BOT_ID = '200000000000000002';
const TRUSTED_USER_ID = '300000000000000003';
const TRUSTED_BOT_ID = '400000000000000004';
const NORMAL_ACTOR_ID = '500000000000000005';

let passed = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  resetAntiNukeTrackers();
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

function cleanup() {
  for (const gid of [TEST_GUILD_A, TEST_GUILD_B]) {
    db.prepare('DELETE FROM anti_nuke_events WHERE guild_id = ?').run(gid);
    db.prepare('DELETE FROM anti_nuke_policies WHERE guild_id = ?').run(gid);
    db.prepare('DELETE FROM protection_configs WHERE guild_id = ?').run(gid);
    db.prepare('DELETE FROM security_incidents WHERE guild_id = ?').run(gid);
    db.prepare('DELETE FROM autopilot_events WHERE guild_id = ?').run(gid);
  }
  resetAntiNukeTrackers();
}

async function main() {
  cleanup();
  try {
    await runTest('Per-guild policy defaults, isolation, and protection_configs sync', () => {
      const defA = getAntiNukePolicy(TEST_GUILD_A);
      assert.equal(defA.enabled, 1);
      assert.equal(defA.trusted_hard_cap_multiplier, 3);
      assert.equal(defA.restore_deleted_channels, 1);
      assert.equal(defA.restore_deleted_roles, 1);

      const updatedA = updateAntiNukePolicy(TEST_GUILD_A, {
        window_seconds: 90,
        max_channel_deletes: 4,
        max_channel_creates: 6,
        max_role_deletes: 3,
        max_bans: 5,
        trusted_user_ids: `${TRUSTED_USER_ID}, not-an-id, 123`,
        trusted_bot_ids: TRUSTED_BOT_ID,
        trusted_hard_cap_multiplier: 4,
        punish_action: 'kick',
        spam_punish_action: 'strip_and_timeout',
      });

      assert.equal(updatedA.window_seconds, 90);
      assert.equal(updatedA.max_channel_deletes, 4);
      assert.equal(updatedA.trusted_user_ids, TRUSTED_USER_ID);
      assert.equal(updatedA.trusted_bot_ids, TRUSTED_BOT_ID);
      assert.equal(updatedA.trusted_hard_cap_multiplier, 4);
      assert.equal(updatedA.punish_action, 'kick');

      // Guild B must remain completely independent
      const defB = getAntiNukePolicy(TEST_GUILD_B);
      assert.equal(defB.window_seconds, 60);
      assert.equal(defB.max_channel_deletes, 2);
      assert.equal(defB.trusted_user_ids, '');

      // Legacy protection_configs sync
      const protA = getProtectionConfig(TEST_GUILD_A);
      assert.equal(protA.anti_nuke_max_deletes, 4);
      assert.equal(protA.anti_nuke_max_bans, 5);
      assert.equal(protA.whitelist_user_ids, TRUSTED_USER_ID);
    });

    await runTest('Trusted system enforces hard-cap multiplier and never grants unlimited bypass', () => {
      const policy = {
        trusted_user_ids: TRUSTED_USER_ID,
        trusted_bot_ids: TRUSTED_BOT_ID,
        trusted_hard_cap_multiplier: 3,
      };

      const selfEval = evaluateActorTrust({
        actorId: BOT_ID,
        guildOwnerId: OWNER_ID,
        botUserId: BOT_ID,
        policy,
      });
      assert.equal(selfEval.level, 'self');
      assert.equal(selfEval.exempt, true);

      const ownerEval = evaluateActorTrust({
        actorId: OWNER_ID,
        guildOwnerId: OWNER_ID,
        botUserId: BOT_ID,
        policy,
      });
      assert.equal(ownerEval.level, 'owner');
      assert.equal(ownerEval.exempt, true);

      const trustedUserEval = evaluateActorTrust({
        actorId: TRUSTED_USER_ID,
        guildOwnerId: OWNER_ID,
        botUserId: BOT_ID,
        policy,
      });
      assert.equal(trustedUserEval.level, 'trusted');
      assert.equal(trustedUserEval.exempt, false);
      assert.equal(trustedUserEval.multiplier, 3);

      const trustedBotEval = evaluateActorTrust({
        actorId: TRUSTED_BOT_ID,
        guildOwnerId: OWNER_ID,
        botUserId: BOT_ID,
        policy,
      });
      assert.equal(trustedBotEval.level, 'trusted');
      assert.equal(trustedBotEval.exempt, false);
      assert.equal(trustedBotEval.multiplier, 3);

      const normalEval = evaluateActorTrust({
        actorId: NORMAL_ACTOR_ID,
        guildOwnerId: OWNER_ID,
        botUserId: BOT_ID,
        policy,
      });
      assert.equal(normalEval.level, 'normal');
      assert.equal(normalEval.exempt, false);
      assert.equal(normalEval.multiplier, 1);

      const unknownEval = evaluateActorTrust({
        actorId: null,
        guildOwnerId: OWNER_ID,
        botUserId: BOT_ID,
        policy,
      });
      assert.equal(unknownEval.level, 'normal');
      assert.equal(unknownEval.exempt, false);
      assert.equal(unknownEval.multiplier, 1);
    });

    await runTest('detectDangerousPermissionsAdded flags only newly added dangerous permissions', () => {
      const base = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages;
      const unchanged = base | PermissionFlagsBits.AddReactions;
      assert.deepEqual(detectDangerousPermissionsAdded(base, unchanged), []);

      const escalated = base | PermissionFlagsBits.Administrator | PermissionFlagsBits.ManageRoles;
      const added = detectDangerousPermissionsAdded(base, escalated);
      assert.ok(added.includes('Administrator'));
      assert.ok(added.includes('ManageRoles'));
      assert.ok(!added.includes('BanMembers'));

      // Existing dangerous permission kept without new escalation must NOT fire
      assert.deepEqual(detectDangerousPermissionsAdded(escalated, escalated), []);
    });

    await runTest('Sliding hit tracker and weighted Admin Abuse scoring expire properly', () => {
      const t0 = 1_000_000;
      assert.equal(recordSlidingHit('k1', 10_000, t0), 1);
      assert.equal(recordSlidingHit('k1', 10_000, t0 + 5_000), 2);
      // Old entry expires after window
      assert.equal(recordSlidingHit('k1', 10_000, t0 + 11_000), 2);

      const r1 = recordAdminAbuseHit(TEST_GUILD_A, NORMAL_ACTOR_ID, 'channel_create', 60_000, t0);
      assert.equal(r1.totalScore, 1);
      const r2 = recordAdminAbuseHit(TEST_GUILD_A, NORMAL_ACTOR_ID, 'role_delete', 60_000, t0 + 2_000);
      assert.equal(r2.totalScore, 4);
      const r3 = recordAdminAbuseHit(TEST_GUILD_A, NORMAL_ACTOR_ID, 'mass_ban', 60_000, t0 + 4_000);
      assert.equal(r3.totalScore, 6);
      assert.equal(r3.breakdown['channel_create'], 1);
      assert.equal(r3.breakdown['role_delete'], 1);
      assert.equal(r3.breakdown['mass_ban'], 1);

      // After 61 seconds all prior hits expire
      const rExpired = recordAdminAbuseHit(TEST_GUILD_A, NORMAL_ACTOR_ID, 'spam', 60_000, t0 + 65_000);
      assert.equal(rExpired.totalScore, 0.5);
    });

    await runTest('canConsumeRestoreSlot enforces Discord API rate-limit bucket (5 per 10s)', () => {
      const t0 = 2_000_000;
      for (let i = 0; i < 5; i++) {
        assert.equal(canConsumeRestoreSlot(TEST_GUILD_A, 5, t0 + i * 500), true);
      }
      assert.equal(canConsumeRestoreSlot(TEST_GUILD_A, 5, t0 + 3_000), false);
      // Independent guild bucket unaffected
      assert.equal(canConsumeRestoreSlot(TEST_GUILD_B, 5, t0 + 3_000), true);
      // Slot opens after 10s window passes
      assert.equal(canConsumeRestoreSlot(TEST_GUILD_A, 5, t0 + 11_000), true);
    });

    await runTest('evaluateMessageSpam detects rate_burst, duplicate_messages, and link_burst', () => {
      const policy = {
        spam_max_messages: 4,
        spam_window_seconds: 5,
        spam_link_burst_max: 2,
        spam_punish_action: 'delete_and_timeout' as const,
      };
      const t0 = 3_000_000;

      // 1) Link burst
      const l1 = evaluateMessageSpam({ guildId: TEST_GUILD_A, userId: 'u_link', content: 'check https://a.test', policy, now: t0 });
      assert.equal(l1.triggered, false);
      const l2 = evaluateMessageSpam({ guildId: TEST_GUILD_A, userId: 'u_link', content: 'join discord.gg/abc123', policy, now: t0 + 500 });
      assert.equal(l2.triggered, true);
      assert.equal(l2.reason, 'link_burst');
      assert.equal(l2.recommendedPenalty, 'delete_and_timeout');

      // 2) Duplicate messages
      const d1 = evaluateMessageSpam({ guildId: TEST_GUILD_A, userId: 'u_dup', content: 'Hello spam', policy, now: t0 });
      const d2 = evaluateMessageSpam({ guildId: TEST_GUILD_A, userId: 'u_dup', content: 'hello   spam', policy, now: t0 + 400 });
      assert.equal(d1.triggered, false);
      assert.equal(d2.triggered, false);
      const d3 = evaluateMessageSpam({ guildId: TEST_GUILD_A, userId: 'u_dup', content: 'HELLO SPAM', policy, now: t0 + 800 });
      assert.equal(d3.triggered, true);
      assert.equal(d3.reason, 'duplicate_messages');

      // 3) Rate burst (distinct messages)
      let burstRes = null;
      for (let i = 1; i <= 5; i++) {
        burstRes = evaluateMessageSpam({
          guildId: TEST_GUILD_A,
          userId: 'u_rate',
          content: `unique message number ${i}`,
          policy,
          now: t0 + i * 200,
        });
      }
      assert.equal(burstRes?.triggered, true);
      assert.equal(burstRes?.reason, 'rate_burst');
    });

    await runTest('applyAntiNukePunishment strictly refuses unconfirmed actors and guild owner', async () => {
      const policy = getAntiNukePolicy(TEST_GUILD_A);
      const mockGuild = {
        id: TEST_GUILD_A,
        ownerId: OWNER_ID,
      } as unknown as Guild;

      const unconfirmedRes = await applyAntiNukePunishment({
        guild: mockGuild,
        actorId: NORMAL_ACTOR_ID,
        actorConfirmed: false,
        policy,
        reason: 'audit log delayed',
      });
      assert.equal(unconfirmedRes.punished, false);
      assert.equal(unconfirmedRes.skippedReason, 'UNCONFIRMED_ACTOR');

      const ownerRes = await applyAntiNukePunishment({
        guild: mockGuild,
        actorId: OWNER_ID,
        actorConfirmed: true,
        policy,
        reason: 'owner test',
      });
      assert.equal(ownerRes.punished, false);
      assert.equal(ownerRes.skippedReason, 'GUILD_OWNER');
    });

    await runTest('Forensic event storage, filtering, mirroring, and status updates work', () => {
      const ev1 = recordAntiNukeEvent({
        guild_id: TEST_GUILD_A,
        event_type: 'channel_delete',
        severity: 'critical',
        actor_id: NORMAL_ACTOR_ID,
        actor_name: 'raider_one',
        actor_confirmed: true,
        target_type: 'channel',
        target_id: '777000000000000001',
        target_name: '#general',
        risk_score: 120,
        evidence: { auditEntryId: 'audit-123' },
        action_taken: 'تمت استعادة القناة وسحب الرتب',
        restored: true,
      });
      assert.equal(ev1.actor_confirmed, 1);
      assert.equal(ev1.restored, 1);
      assert.equal(ev1.status, 'open');

      recordAntiNukeEvent({
        guild_id: TEST_GUILD_A,
        event_type: 'spam',
        severity: 'medium',
        actor_id: '600000000000000006',
        actor_name: 'spammer',
        actor_confirmed: true,
        target_type: 'channel',
        target_id: '777000000000000002',
        target_name: '#chat',
        risk_score: 45,
        action_taken: 'حذف + تايم آوت',
      });

      assert.equal(listAntiNukeEvents(TEST_GUILD_A).length, 2);
      assert.equal(listAntiNukeEvents(TEST_GUILD_A, { event_type: 'channel_delete' }).length, 1);
      assert.equal(listAntiNukeEvents(TEST_GUILD_A, { severity: 'critical' }).length, 1);
      assert.equal(listAntiNukeEvents(TEST_GUILD_A, { actor_id: NORMAL_ACTOR_ID }).length, 1);

      const resolved = updateAntiNukeEventStatus(TEST_GUILD_A, ev1.id, 'resolved');
      assert.equal(resolved?.status, 'resolved');

      // High/critical events mirrored into security_incidents and autopilot_events
      const mirroredIncident = db
        .prepare('SELECT COUNT(*) as c FROM security_incidents WHERE guild_id = ?')
        .get(TEST_GUILD_A) as { c: number };
      assert.equal(mirroredIncident.c, 1);
      const mirroredAutopilot = db
        .prepare('SELECT COUNT(*) as c FROM autopilot_events WHERE guild_id = ?')
        .get(TEST_GUILD_A) as { c: number };
      assert.equal(mirroredAutopilot.c, 1);
    });

    console.log(`\nALL ${passed} ANTI-NUKE TESTS PASSED!`);
  } finally {
    cleanup();
  }
}

void main().catch((err) => {
  console.error('ANTI-NUKE TEST FAILED:', err);
  process.exit(1);
});
