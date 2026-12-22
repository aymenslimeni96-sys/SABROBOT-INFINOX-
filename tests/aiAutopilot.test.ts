import assert from 'node:assert/strict';
import { db, getProtectionConfig } from '../server/db.ts';
import {
  createAutopilotProposal,
  createAutopilotRule,
  deleteAutopilotRule,
  executeAutopilotProposal,
  generateAutopilotReport,
  getAutopilotConfig,
  getAutopilotOverview,
  listAutopilotEvents,
  listAutopilotRules,
  recordAutopilotEvent,
  rejectAutopilotProposal,
  updateAutopilotConfig,
  updateAutopilotEventStatus,
  updateAutopilotRule,
} from '../server/aiAutopilot.ts';

const TEST_GUILD_ID = '999999999999999991';

function cleanup() {
  db.prepare('DELETE FROM autopilot_configs WHERE guild_id = ?').run(TEST_GUILD_ID);
  db.prepare('DELETE FROM autopilot_rules WHERE guild_id = ?').run(TEST_GUILD_ID);
  db.prepare('DELETE FROM autopilot_events WHERE guild_id = ?').run(TEST_GUILD_ID);
  db.prepare('DELETE FROM autopilot_proposals WHERE guild_id = ?').run(TEST_GUILD_ID);
  db.prepare('DELETE FROM autopilot_reports WHERE guild_id = ?').run(TEST_GUILD_ID);
  db.prepare('DELETE FROM protection_configs WHERE guild_id = ?').run(TEST_GUILD_ID);
}

async function run() {
  cleanup();
  try {
    // 1. Default config & seeded rules
    const initialCfg = getAutopilotConfig(TEST_GUILD_ID);
    assert.equal(initialCfg.enabled, 0, 'Autopilot should default to disabled');
    const seededRules = listAutopilotRules(TEST_GUILD_ID);
    assert.ok(seededRules.length >= 5, 'Should seed at least 5 default automation rules');

    // 2. Config update syncs with protection_configs
    const updatedCfg = updateAutopilotConfig(TEST_GUILD_ID, {
      enabled: true,
      mode: 'balanced',
      anti_raid_auto: true,
      anti_spam_auto: true,
      anti_nuke_auto: true,
    });
    assert.equal(updatedCfg.enabled, 1);
    assert.equal(updatedCfg.mode, 'balanced');
    const protCfg = getProtectionConfig(TEST_GUILD_ID);
    assert.equal(protCfg.anti_raid_enabled, 1, 'anti_raid_auto must sync to protection_configs');
    assert.equal(protCfg.anti_spam_enabled, 1, 'anti_spam_auto must sync to protection_configs');
    assert.equal(protCfg.anti_nuke_enabled, 1, 'anti_nuke_auto must sync to protection_configs');

    // 3. Rules CRUD & mandatory confirmation on lockdown rules
    const createdRule = createAutopilotRule(TEST_GUILD_ID, {
      name: 'Test Lockdown Rule',
      rule_type: 'raid_spike',
      threshold: 12,
      window_seconds: 20,
      action_type: 'recommend_lockdown',
      requires_confirmation: false, // should be forced to 1!
    });
    assert.equal(
      createdRule.requires_confirmation,
      1,
      'recommend_lockdown must always require confirmation',
    );
    const toggledRule = updateAutopilotRule(TEST_GUILD_ID, createdRule.id, { enabled: false });
    assert.equal(toggledRule?.enabled, 0);
    assert.equal(deleteAutopilotRule(TEST_GUILD_ID, createdRule.id), true);

    // 4. Event logging & status transition
    const ev = recordAutopilotEvent({
      guild_id: TEST_GUILD_ID,
      severity: 'critical',
      category: 'raid',
      title: 'Test Raid Alert',
      description: 'Detected synthetic test join burst',
      source: 'autopilot_engine',
    });
    assert.equal(ev.status, 'open');
    const filtered = listAutopilotEvents(TEST_GUILD_ID, { severity: 'critical', category: 'raid' });
    assert.equal(filtered.length, 1);
    const mitigated = updateAutopilotEventStatus(TEST_GUILD_ID, ev.id, 'mitigated');
    assert.equal(mitigated?.status, 'mitigated');

    // 5. Confirmation gate on critical proposal
    const prop = createAutopilotProposal({
      guild_id: TEST_GUILD_ID,
      event_id: ev.id,
      title: 'Emergency Lockdown Test',
      description: 'Lock all public channels',
      action_type: 'emergency_lockdown',
      requested_by: 'test_runner',
    });
    assert.equal(prop.requires_confirmation, 1);
    assert.equal(prop.risk_level, 'critical');

    let blockedWithoutConfirm = false;
    try {
      await executeAutopilotProposal(
        TEST_GUILD_ID,
        prop.id,
        { userId: '1', username: 'tester' },
        false,
      );
    } catch {
      blockedWithoutConfirm = true;
    }
    assert.equal(blockedWithoutConfirm, true, 'Must reject unconfirmed critical proposal execution');

    const rejected = rejectAutopilotProposal(TEST_GUILD_ID, prop.id, 'tester');
    assert.equal(rejected?.status, 'rejected');

    // 6. Real daily & weekly report generation
    const daily = await generateAutopilotReport(TEST_GUILD_ID, 'daily', false);
    const dailySummary = JSON.parse(daily.summary_json) as { totalEvents: number; criticalEvents: number; raidEvents: number };
    assert.equal(dailySummary.totalEvents, 1);
    assert.equal(dailySummary.criticalEvents, 1);
    assert.equal(dailySummary.raidEvents, 1);

    const weekly = await generateAutopilotReport(TEST_GUILD_ID, 'weekly', false);
    assert.equal(weekly.period, 'weekly');

    // 7. Overview aggregation
    const ov = getAutopilotOverview(TEST_GUILD_ID);
    assert.equal(ov.stats.totalEvents, 1);
    assert.equal(ov.stats.reportsCount, 2);

    console.log('ALL AI AUTOPILOT TESTS PASSED (7/7)');
  } finally {
    cleanup();
  }
}

run().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
