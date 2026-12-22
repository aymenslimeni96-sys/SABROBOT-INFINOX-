import {
  addAuditLog,
} from './db.ts';
import {
  addBackupRestoreLog,
  createServerBackupSnapshot,
  getBackupSchedule,
  getServerBackupById,
  pruneAutoBackups,
  restoreServerBackupConfig,
  upsertBackupSchedule,
  type ServerBackupRecord,
} from './dbExtra.ts';
import {
  discordBotFetch,
  getBotToken,
  type DiscordChannel,
  type DiscordGuildDetail,
  type DiscordRole,
} from './discordApi.ts';

export interface ParsedBackupSnapshot {
  version?: number;
  exportedAt?: number;
  guildId?: string;
  discordGuildMeta?: Partial<DiscordGuildDetail> | null;
  discordChannels?: DiscordChannel[];
  discordRoles?: DiscordRole[];
  settings?: Record<string, unknown>;
}

export interface BackupRestoreOptions {
  restoreRoles: boolean;
  restoreChannels: boolean;
  restorePermissions: boolean;
  restoreGuildSettings: boolean;
  restoreBotConfig: boolean;
  safeMode: boolean;
}

export interface RestorePreviewResult {
  backupId: number;
  backupName: string;
  createdAt: number;
  botAvailable: boolean;
  rolesToCreate: Array<{ name: string; color: number; permissions: string }>;
  rolesMatchedExisting: Array<{ name: string; liveId: string }>;
  categoriesToCreate: Array<{ name: string; position: number }>;
  categoriesMatchedExisting: Array<{ name: string; liveId: string }>;
  channelsToCreate: Array<{ name: string; type: number; categoryName: string | null; overwritesCount: number }>;
  channelsMatchedExisting: Array<{ name: string; type: number; liveId: string }>;
  overwritesCount: number;
  guildSettingsToApply: Array<{ key: string; value: string }>;
  apiLimitations: string[];
}

export interface RestoreStepLog {
  phase: 'config' | 'roles' | 'categories' | 'channels' | 'permissions' | 'guild_settings';
  target: string;
  action: 'created' | 'updated' | 'skipped' | 'failed';
  detail: string;
}

function norm(name: string | undefined | null): string {
  return (name || '').trim().toLowerCase();
}

export async function captureLiveServerBackup(
  guildId: string,
  name: string,
  createdBy: string,
  backupType: 'manual' | 'auto' = 'manual',
): Promise<ServerBackupRecord> {
  let channels: DiscordChannel[] = [];
  let roles: DiscordRole[] = [];
  let guildMeta: Record<string, unknown> | null = null;

  if (getBotToken()) {
    try {
      const [detail, chs, rls] = await Promise.all([
        discordBotFetch<DiscordGuildDetail>(`/guilds/${guildId}?with_counts=true`).catch(() => null),
        discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`),
        discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`),
      ]);
      channels = [...chs].sort((a, b) => a.position - b.position);
      roles = [...rls].sort((a, b) => b.position - a.position);
      if (detail) {
        guildMeta = {
          id: detail.id,
          name: detail.name,
          verification_level: detail.verification_level ?? 0,
          default_message_notifications: detail.default_message_notifications ?? 0,
          explicit_content_filter: detail.explicit_content_filter ?? 0,
          afk_timeout: detail.afk_timeout ?? 300,
          preferred_locale: detail.preferred_locale ?? 'en-US',
          system_channel_flags: detail.system_channel_flags ?? 0,
        };
      }
    } catch {
      // Allow config-only snapshot if bot lacks permissions
    }
  }

  const record = createServerBackupSnapshot(
    guildId,
    name,
    createdBy,
    channels,
    roles,
    guildMeta,
    backupType,
  );

  if (backupType === 'auto') {
    const sched = getBackupSchedule(guildId);
    pruneAutoBackups(guildId, sched.max_keep);
    const now = Date.now();
    upsertBackupSchedule(guildId, {
      last_backup_at: now,
      next_backup_at: sched.enabled ? now + sched.interval_hours * 3_600_000 : 0,
    });
  }

  return record;
}

export async function previewBackupRestore(
  guildId: string,
  backupId: number,
): Promise<RestorePreviewResult> {
  const row = getServerBackupById(guildId, backupId);
  if (!row) {
    throw new Error('النسخة الاحتياطية غير موجودة.');
  }

  let snap: ParsedBackupSnapshot;
  try {
    snap = JSON.parse(row.snapshot_json) as ParsedBackupSnapshot;
  } catch {
    throw new Error('بيانات النسخة الاحتياطية غير صالحة أو تالفة.');
  }
  const snapRoles = Array.isArray(snap.discordRoles) ? snap.discordRoles : [];
  const snapChannels = Array.isArray(snap.discordChannels) ? snap.discordChannels : [];

  let liveRoles: DiscordRole[] = [];
  let liveChannels: DiscordChannel[] = [];
  let botAvailable = false;

  if (getBotToken()) {
    try {
      [liveRoles, liveChannels] = await Promise.all([
        discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`),
        discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`),
      ]);
      botAvailable = true;
    } catch {
      botAvailable = false;
    }
  }

  const liveRoleMap = new Map<string, DiscordRole>();
  for (const r of liveRoles) {
    liveRoleMap.set(norm(r.name), r);
  }

  const rolesToCreate: RestorePreviewResult['rolesToCreate'] = [];
  const rolesMatchedExisting: RestorePreviewResult['rolesMatchedExisting'] = [];

  for (const sr of snapRoles) {
    if (sr.name === '@everyone' || sr.managed) continue;
    const match = liveRoleMap.get(norm(sr.name));
    if (match) {
      rolesMatchedExisting.push({ name: sr.name, liveId: match.id });
    } else {
      rolesToCreate.push({
        name: sr.name,
        color: sr.color || 0,
        permissions: sr.permissions || '0',
      });
    }
  }

  const snapCategories = snapChannels.filter((c) => c.type === 4).sort((a, b) => a.position - b.position);
  const snapCategoryById = new Map(snapCategories.map((c) => [c.id, c]));

  const liveCatByName = new Map<string, DiscordChannel>();
  for (const lc of liveChannels.filter((c) => c.type === 4)) {
    liveCatByName.set(norm(lc.name), lc);
  }

  const categoriesToCreate: RestorePreviewResult['categoriesToCreate'] = [];
  const categoriesMatchedExisting: RestorePreviewResult['categoriesMatchedExisting'] = [];

  for (const sc of snapCategories) {
    const match = liveCatByName.get(norm(sc.name));
    if (match) {
      categoriesMatchedExisting.push({ name: sc.name, liveId: match.id });
    } else {
      categoriesToCreate.push({ name: sc.name, position: sc.position });
    }
  }

  const channelsToCreate: RestorePreviewResult['channelsToCreate'] = [];
  const channelsMatchedExisting: RestorePreviewResult['channelsMatchedExisting'] = [];
  let overwritesCount = 0;

  for (const ch of snapChannels) {
    overwritesCount += Array.isArray(ch.permission_overwrites) ? ch.permission_overwrites.length : 0;
    if (ch.type === 4) continue;
    const parentSnap = ch.parent_id ? snapCategoryById.get(ch.parent_id) : undefined;
    const liveParent = parentSnap ? liveCatByName.get(norm(parentSnap.name)) : undefined;

    const existing = liveChannels.find(
      (lc) =>
        lc.type === ch.type &&
        norm(lc.name) === norm(ch.name) &&
        ((liveParent && lc.parent_id === liveParent.id) || (!parentSnap && !lc.parent_id) || !liveParent),
    );

    if (existing) {
      channelsMatchedExisting.push({ name: ch.name, type: ch.type, liveId: existing.id });
    } else {
      channelsToCreate.push({
        name: ch.name,
        type: ch.type,
        categoryName: parentSnap?.name || null,
        overwritesCount: Array.isArray(ch.permission_overwrites) ? ch.permission_overwrites.length : 0,
      });
    }
  }

  const guildSettingsToApply: Array<{ key: string; value: string }> = [];
  if (snap.discordGuildMeta) {
    if (snap.discordGuildMeta.name) {
      guildSettingsToApply.push({ key: 'name', value: String(snap.discordGuildMeta.name) });
    }
    if (snap.discordGuildMeta.verification_level !== undefined) {
      guildSettingsToApply.push({
        key: 'verification_level',
        value: String(snap.discordGuildMeta.verification_level),
      });
    }
    if (snap.discordGuildMeta.default_message_notifications !== undefined) {
      guildSettingsToApply.push({
        key: 'default_message_notifications',
        value: String(snap.discordGuildMeta.default_message_notifications),
      });
    }
    if (snap.discordGuildMeta.explicit_content_filter !== undefined) {
      guildSettingsToApply.push({
        key: 'explicit_content_filter',
        value: String(snap.discordGuildMeta.explicit_content_filter),
      });
    }
  }

  return {
    backupId: row.id,
    backupName: row.name,
    createdAt: row.created_at,
    botAvailable,
    rolesToCreate,
    rolesMatchedExisting,
    categoriesToCreate,
    categoriesMatchedExisting,
    channelsToCreate,
    channelsMatchedExisting,
    overwritesCount,
    guildSettingsToApply,
    apiLimitations: [
      'لا تسمح Discord API باستعادة الأعضاء الذين غادروا السيرفر أو طُردوا.',
      'لا تسمح Discord API باستعادة الرسائل المحذوفة داخل القنوات.',
      'تتم الاستعادة في الوضع الآمن عبر إنشاء العناصر المفقودة وتحديث الصلاحيات دون حذف أو تكرار العناصر الموجودة.',
    ],
  };
}

function remapOverwrites(
  overwrites: DiscordChannel['permission_overwrites'],
  roleIdMap: Map<string, string>,
  liveGuildId: string,
  backupGuildId: string | undefined,
): Array<{ id: string; type: number; allow: string; deny: string }> {
  if (!Array.isArray(overwrites)) return [];
  const mapped: Array<{ id: string; type: number; allow: string; deny: string }> = [];
  for (const ow of overwrites) {
    if (!ow || !ow.id) continue;
    if (ow.type === 0) {
      // Role overwrite (@everyone or specific role)
      let targetRoleId = ow.id;
      if (ow.id === backupGuildId || ow.id === liveGuildId) {
        targetRoleId = liveGuildId;
      } else {
        const remapped = roleIdMap.get(ow.id);
        if (!remapped) continue;
        targetRoleId = remapped;
      }
      mapped.push({
        id: targetRoleId,
        type: 0,
        allow: String(ow.allow || '0'),
        deny: String(ow.deny || '0'),
      });
    } else if (ow.type === 1) {
      // Member overwrite (keep ID as-is if valid snowflake)
      if (/^\d{15,22}$/.test(ow.id)) {
        mapped.push({
          id: ow.id,
          type: 1,
          allow: String(ow.allow || '0'),
          deny: String(ow.deny || '0'),
        });
      }
    }
  }
  return mapped;
}

export async function executeBackupRestore(
  guildId: string,
  backupId: number,
  actorId: string,
  actorName: string,
  options: BackupRestoreOptions,
): Promise<{
  ok: boolean;
  logs: RestoreStepLog[];
  summary: {
    rolesCreated: number;
    rolesUpdated: number;
    categoriesCreated: number;
    channelsCreated: number;
    permissionsUpdated: number;
    failedCount: number;
  };
}> {
  const row = getServerBackupById(guildId, backupId);
  if (!row) {
    throw new Error('النسخة الاحتياطية غير موجودة.');
  }

  let snap: ParsedBackupSnapshot;
  try {
    snap = JSON.parse(row.snapshot_json) as ParsedBackupSnapshot;
  } catch {
    throw new Error('بيانات النسخة الاحتياطية غير صالحة أو تالفة.');
  }
  const logs: RestoreStepLog[] = [];
  const summary = {
    rolesCreated: 0,
    rolesUpdated: 0,
    categoriesCreated: 0,
    channelsCreated: 0,
    permissionsUpdated: 0,
    failedCount: 0,
  };

  // Phase 1: SABROBOT config restoration
  if (options.restoreBotConfig) {
    restoreServerBackupConfig(guildId, backupId);
    logs.push({
      phase: 'config',
      target: 'إعدادات SABROBOT',
      action: 'updated',
      detail: 'تمت استعادة إعدادات الترحيب والتذاكر والحماية والسجلات والاقتصاد.',
    });
  }

  const needsDiscordApi =
    options.restoreRoles || options.restoreChannels || options.restorePermissions || options.restoreGuildSettings;

  if (needsDiscordApi && !getBotToken()) {
    logs.push({
      phase: 'config',
      target: 'Discord API',
      action: 'skipped',
      detail: 'توكن البوت غير مضبوط، فتم الاكتفاء باستعادة إعدادات لوحة التحكم.',
    });
  } else if (needsDiscordApi) {
    let liveRoles = await discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`);
    let liveChannels = await discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`);

    const snapRoles = Array.isArray(snap.discordRoles) ? snap.discordRoles : [];
    const snapChannels = Array.isArray(snap.discordChannels) ? snap.discordChannels : [];

    // Role mapping: backupRoleId -> liveRoleId
    const roleIdMap = new Map<string, string>();
    roleIdMap.set(guildId, guildId);
    if (snap.guildId) roleIdMap.set(snap.guildId, guildId);

    const liveRolesByName = new Map<string, DiscordRole>();
    for (const lr of liveRoles) {
      liveRolesByName.set(norm(lr.name), lr);
    }

    // Seed map for already existing roles
    for (const sr of snapRoles) {
      if (sr.name === '@everyone') {
        roleIdMap.set(sr.id, guildId);
        continue;
      }
      const match = liveRolesByName.get(norm(sr.name));
      if (match) {
        roleIdMap.set(sr.id, match.id);
      }
    }

    // Phase 2: Roles
    if (options.restoreRoles) {
      // Create lowest position first so ordering naturally stacks upward
      const orderedSnapRoles = [...snapRoles]
        .filter((r) => r.name !== '@everyone' && !r.managed)
        .sort((a, b) => a.position - b.position);

      for (const sr of orderedSnapRoles) {
        const existing = liveRolesByName.get(norm(sr.name));
        if (existing) {
          roleIdMap.set(sr.id, existing.id);
          if (options.restorePermissions) {
            try {
              await discordBotFetch(`/guilds/${guildId}/roles/${existing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                  color: sr.color ?? 0,
                  hoist: Boolean(sr.hoist),
                  mentionable: Boolean(sr.mentionable),
                  permissions: sr.permissions || '0',
                }),
              });
              summary.rolesUpdated++;
              logs.push({
                phase: 'roles',
                target: `@${sr.name}`,
                action: 'updated',
                detail: 'مطابقة الرتبة الموجودة (منع التكرار) وتحديث صلاحياتها ولونها.',
              });
            } catch (err) {
              summary.failedCount++;
              logs.push({
                phase: 'roles',
                target: `@${sr.name}`,
                action: 'failed',
                detail: err instanceof Error ? err.message : 'تعذر تحديث صلاحيات الرتبة (ربما أعلى من رتبة البوت).',
              });
            }
          } else {
            logs.push({
              phase: 'roles',
              target: `@${sr.name}`,
              action: 'skipped',
              detail: 'الرتبة موجودة مسبقاً (تم منع التكرار).',
            });
          }
          continue;
        }

        try {
          const created = await discordBotFetch<DiscordRole>(`/guilds/${guildId}/roles`, {
            method: 'POST',
            body: JSON.stringify({
              name: sr.name.slice(0, 100),
              color: sr.color ?? 0,
              hoist: Boolean(sr.hoist),
              mentionable: Boolean(sr.mentionable),
              permissions: sr.permissions || '0',
            }),
          });
          roleIdMap.set(sr.id, created.id);
          liveRolesByName.set(norm(created.name), created);
          summary.rolesCreated++;
          logs.push({
            phase: 'roles',
            target: `@${created.name}`,
            action: 'created',
            detail: 'تم إعادة إنشاء الرتبة المفقودة مع صلاحياتها.',
          });
        } catch (err) {
          summary.failedCount++;
          logs.push({
            phase: 'roles',
            target: `@${sr.name}`,
            action: 'failed',
            detail: err instanceof Error ? err.message : 'تعذر إنشاء الرتبة.',
          });
        }
      }

      // Restore role positions best-effort
      const posUpdates: Array<{ id: string; position: number }> = [];
      for (const sr of orderedSnapRoles) {
        const lid = roleIdMap.get(sr.id);
        if (lid && sr.position > 0) {
          posUpdates.push({ id: lid, position: sr.position });
        }
      }
      if (posUpdates.length > 0) {
        await discordBotFetch(`/guilds/${guildId}/roles`, {
          method: 'PATCH',
          body: JSON.stringify(posUpdates),
        }).catch(() => {});
      }
    }

    // Phase 3 & 4: Categories and Channels
    if (options.restoreChannels || options.restorePermissions) {
      const categoryIdMap = new Map<string, string>();
      const liveCatByName = new Map<string, DiscordChannel>();
      for (const lc of liveChannels.filter((c) => c.type === 4)) {
        liveCatByName.set(norm(lc.name), lc);
      }

      const snapCategories = snapChannels.filter((c) => c.type === 4).sort((a, b) => a.position - b.position);
      const snapChildChannels = snapChannels.filter((c) => c.type !== 4).sort((a, b) => a.position - b.position);

      for (const sc of snapCategories) {
        const existingCat = liveCatByName.get(norm(sc.name));
        const overwrites = options.restorePermissions
          ? remapOverwrites(sc.permission_overwrites, roleIdMap, guildId, snap.guildId)
          : undefined;

        if (existingCat) {
          categoryIdMap.set(sc.id, existingCat.id);
          if (options.restorePermissions && overwrites) {
            try {
              await discordBotFetch(`/channels/${existingCat.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                  position: sc.position,
                  permission_overwrites: overwrites,
                }),
              });
              summary.permissionsUpdated++;
              logs.push({
                phase: 'categories',
                target: `📁 ${sc.name}`,
                action: 'updated',
                detail: 'تم تحديث صلاحيات وترتيب التصنيف الموجود دون تكرار.',
              });
            } catch (err) {
              summary.failedCount++;
              logs.push({
                phase: 'categories',
                target: `📁 ${sc.name}`,
                action: 'failed',
                detail: err instanceof Error ? err.message : 'تعذر تحديث التصنيف.',
              });
            }
          }
          continue;
        }

        if (!options.restoreChannels) continue;

        try {
          const createdCat = await discordBotFetch<DiscordChannel>(`/guilds/${guildId}/channels`, {
            method: 'POST',
            body: JSON.stringify({
              name: sc.name.slice(0, 100),
              type: 4,
              position: sc.position,
              permission_overwrites: overwrites,
            }),
          });
          categoryIdMap.set(sc.id, createdCat.id);
          liveCatByName.set(norm(createdCat.name), createdCat);
          summary.categoriesCreated++;
          logs.push({
            phase: 'categories',
            target: `📁 ${createdCat.name}`,
            action: 'created',
            detail: 'تمت استعادة التصنيف المفقود مع صلاحياته.',
          });
        } catch (err) {
          summary.failedCount++;
          logs.push({
            phase: 'categories',
            target: `📁 ${sc.name}`,
            action: 'failed',
            detail: err instanceof Error ? err.message : 'تعذر إنشاء التصنيف.',
          });
        }
      }

      // Refresh live channels after category creations
      liveChannels = await discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`).catch(() => liveChannels);
      const positionUpdates: Array<{ id: string; position: number; parent_id?: string | null }> = [];

      for (const ch of snapChildChannels) {
        const mappedParentId = ch.parent_id ? categoryIdMap.get(ch.parent_id) || null : null;
        const existingCh = liveChannels.find(
          (lc) =>
            lc.type === ch.type &&
            norm(lc.name) === norm(ch.name) &&
            ((mappedParentId && lc.parent_id === mappedParentId) || !ch.parent_id || !mappedParentId),
        );

        const overwrites = options.restorePermissions
          ? remapOverwrites(ch.permission_overwrites, roleIdMap, guildId, snap.guildId)
          : undefined;

        if (existingCh) {
          positionUpdates.push({
            id: existingCh.id,
            position: ch.position,
            ...(mappedParentId ? { parent_id: mappedParentId } : {}),
          });

          if (options.restorePermissions && overwrites) {
            try {
              await discordBotFetch(`/channels/${existingCh.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                  topic: ch.type === 0 || ch.type === 5 ? ch.topic ?? null : undefined,
                  nsfw: Boolean(ch.nsfw),
                  rate_limit_per_user: typeof ch.rate_limit_per_user === 'number' ? ch.rate_limit_per_user : undefined,
                  permission_overwrites: overwrites,
                }),
              });
              summary.permissionsUpdated++;
              logs.push({
                phase: 'permissions',
                target: `#${ch.name}`,
                action: 'updated',
                detail: `مطابقة القناة الموجودة (منع التكرار) وتحديث ${overwrites.length} قاعدة صلاحيات.`,
              });
            } catch (err) {
              summary.failedCount++;
              logs.push({
                phase: 'permissions',
                target: `#${ch.name}`,
                action: 'failed',
                detail: err instanceof Error ? err.message : 'تعذر تحديث صلاحيات القناة.',
              });
            }
          } else {
            logs.push({
              phase: 'channels',
              target: `#${ch.name}`,
              action: 'skipped',
              detail: 'القناة موجودة مسبقاً (تم منع التكرار).',
            });
          }
          continue;
        }

        if (!options.restoreChannels) continue;

        try {
          const isVoice = ch.type === 2 || ch.type === 13;
          const isTextLike = ch.type === 0 || ch.type === 5 || ch.type === 15;
          const body: Record<string, unknown> = {
            name: ch.name.slice(0, 100),
            type: ch.type,
            parent_id: mappedParentId || undefined,
            position: ch.position,
          };
          if (overwrites && overwrites.length > 0) {
            body['permission_overwrites'] = overwrites;
          }
          if (isTextLike) {
            if (ch.topic) body['topic'] = ch.topic.slice(0, 1000);
            if (typeof ch.nsfw === 'boolean') body['nsfw'] = ch.nsfw;
            if (typeof ch.rate_limit_per_user === 'number') {
              body['rate_limit_per_user'] = Math.max(0, Math.min(21600, ch.rate_limit_per_user));
            }
          } else if (isVoice) {
            if (typeof ch.bitrate === 'number') {
              body['bitrate'] = Math.max(8000, Math.min(96000, ch.bitrate));
            }
            if (typeof ch.user_limit === 'number') {
              body['user_limit'] = Math.max(0, Math.min(99, ch.user_limit));
            }
          }

          const createdCh = await discordBotFetch<DiscordChannel>(`/guilds/${guildId}/channels`, {
            method: 'POST',
            body: JSON.stringify(body),
          });
          positionUpdates.push({
            id: createdCh.id,
            position: ch.position,
            ...(mappedParentId ? { parent_id: mappedParentId } : {}),
          });
          summary.channelsCreated++;
          logs.push({
            phase: 'channels',
            target: `#${createdCh.name}`,
            action: 'created',
            detail: `تم إنشاء القناة المفقودة${mappedParentId ? ' داخل تصنيفها' : ''}${overwrites ? ` مع ${overwrites.length} صلاحية` : ''}.`,
          });
        } catch (err) {
          summary.failedCount++;
          logs.push({
            phase: 'channels',
            target: `#${ch.name}`,
            action: 'failed',
            detail: err instanceof Error ? err.message : 'تعذر إنشاء القناة.',
          });
        }
      }

      if (positionUpdates.length > 0) {
        await discordBotFetch(`/guilds/${guildId}/channels`, {
          method: 'PATCH',
          body: JSON.stringify(positionUpdates.slice(0, 100)),
        }).catch(() => {});
      }
    }

    // Phase 5: Guild Settings allowed by Discord API
    if (options.restoreGuildSettings && snap.discordGuildMeta) {
      const meta = snap.discordGuildMeta;
      const guildPatch: Record<string, unknown> = {};
      if (typeof meta.verification_level === 'number') guildPatch['verification_level'] = meta.verification_level;
      if (typeof meta.default_message_notifications === 'number') {
        guildPatch['default_message_notifications'] = meta.default_message_notifications;
      }
      if (typeof meta.explicit_content_filter === 'number') {
        guildPatch['explicit_content_filter'] = meta.explicit_content_filter;
      }
      if (typeof meta.afk_timeout === 'number') guildPatch['afk_timeout'] = meta.afk_timeout;
      if (typeof meta.system_channel_flags === 'number') {
        guildPatch['system_channel_flags'] = meta.system_channel_flags;
      }
      if (Object.keys(guildPatch).length > 0) {
        try {
          await discordBotFetch(`/guilds/${guildId}`, {
            method: 'PATCH',
            body: JSON.stringify(guildPatch),
          });
          logs.push({
            phase: 'guild_settings',
            target: 'إعدادات السيرفر العامة',
            action: 'updated',
            detail: 'تمت استعادة مستوى التحقق والإشعارات وفلتر المحتوى المسموح بها في Discord API.',
          });
        } catch (err) {
          summary.failedCount++;
          logs.push({
            phase: 'guild_settings',
            target: 'إعدادات السيرفر العامة',
            action: 'failed',
            detail: err instanceof Error ? err.message : 'تعذر تعديل إعدادات السيرفر العامة.',
          });
        }
      }
    }
  }

  addBackupRestoreLog({
    guild_id: guildId,
    backup_id: row.id,
    backup_name: row.name,
    actor_id: actorId,
    actor_name: actorName,
    safe_mode: options.safeMode ? 1 : 0,
    summary_json: JSON.stringify({ summary, logs }),
    status: summary.failedCount > 0 ? 'partial' : 'completed',
  });

  addAuditLog({
    guild_id: guildId,
    category: 'settings',
    action: 'استعادة السيرفر من نسخة احتياطية',
    actor_id: actorId,
    actor_name: actorName,
    target_id: String(row.id),
    target_name: row.name,
    details: `رتب منشأة: ${summary.rolesCreated} · تصنيفات: ${summary.categoriesCreated} · قنوات: ${summary.channelsCreated} · صلاحيات: ${summary.permissionsUpdated}`,
    source: 'dashboard',
  });

  return { ok: true, logs, summary };
}
