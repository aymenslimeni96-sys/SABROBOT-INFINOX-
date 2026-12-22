import { isValidSnowflake } from '../shared/urlSafety.ts';
import { assertChannelsInGuild, collectChannelIds } from './guildChannelGuard.ts';
import { addAuditLog } from './db.ts';
import {
  discordBotFetch,
  discordBotFetchRateLimited,
  hexToDiscordColorInt,
  type DiscordChannel,
  type DiscordRole,
} from './discordApi.ts';
import { generateWithResilience } from './gemini.ts';
import { Type } from '@google/genai';

export interface ServerManagerAction {
  type:
    | 'create_role'
    | 'delete_role'
    | 'edit_role'
    | 'assign_role'
    | 'remove_role'
    | 'bulk_assign_role'
    | 'create_channel'
    | 'delete_channel'
    | 'edit_channel'
    | 'lock_channel'
    | 'unlock_channel'
    | 'open_channel'
    | 'close_channel'
    | 'set_slowmode'
    | 'set_channel_visibility'
    | 'move_channel_category'
    | 'create_structure'
    | 'info_query';
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  targetId?: string;
  targetName?: string;
  requiresConfirmation: boolean;
  params: Record<string, unknown>;
}

export interface ServerManagerPlan {
  planId: string;
  prompt: string;
  summaryAr: string;
  summaryEn: string;
  explanationAr: string;
  explanationEn: string;
  requiresConfirmation: boolean;
  affectedCount: {
    channels: number;
    roles: number;
    members: number;
  };
  actions: ServerManagerAction[];
}

export interface ActionExecutionResult {
  actionTitleAr: string;
  actionTitleEn: string;
  targetName?: string;
  success: boolean;
  error?: string;
  details?: string;
}

// In-memory plan store (expires after 15 minutes)

const pendingPlans = new Map<string, { plan: ServerManagerPlan; guildId: string; userId: string; expiresAt: number }>();

function prunePendingPlans(): void {
  const now = Date.now();
  for (const [id, item] of pendingPlans.entries()) {
    if (item.expiresAt < now) pendingPlans.delete(id);
  }
}

// Generate an action plan from natural language instructions
export async function planServerManagement(
  guildId: string,
  userPrompt: string,
  guildContext: {
    channels: DiscordChannel[];
    roles: DiscordRole[];
    botRolePosition?: number;
    memberCount?: number;
  },
  lang = 'ar',
): Promise<ServerManagerPlan> {
  prunePendingPlans();

  const channelsSummary = guildContext.channels.map((c) => ({
    id: c.id,
    name: c.name,
    type: c.type, // 0 = text, 2 = voice, 4 = category, 5 = announcement
    parentId: c.parent_id,
  }));

  const rolesSummary = guildContext.roles.map((r) => ({
    id: r.id,
    name: r.name,
    color: r.color,
    position: r.position,
    managed: r.managed,
  }));

  const systemPrompt = `You are SABROBOT AI Server Manager, an expert Discord administrator engine.
Analyze the user's natural language command in Arabic, English, or any language, and generate an exact, typed action plan to manage the Discord server.

CURRENT SERVER CHANNELS:
${JSON.stringify(channelsSummary.slice(0, 80))}

CURRENT SERVER ROLES:
${JSON.stringify(rolesSummary.slice(0, 60))}

SUPPORTED ACTIONS:
- 'create_role': params: { name: string, colorHex?: string, hoist?: boolean, mentionable?: boolean, permissions?: string }
- 'delete_role': params: { roleId: string, roleName: string } (requiresConfirmation: true)
- 'edit_role': params: { roleId: string, name?: string, colorHex?: string, hoist?: boolean, mentionable?: boolean }
- 'assign_role': params: { roleId: string, userId: string, memberName?: string }
- 'remove_role': params: { roleId: string, userId: string, memberName?: string }
- 'bulk_assign_role': params: { roleId: string, roleName: string, maxEligible?: number } (requiresConfirmation: true)
- 'create_channel': params: { name: string, type: 0 | 2 | 4 | 5, parentId?: string, topic?: string } (0=text, 2=voice, 4=category, 5=announcement)
- 'delete_channel': params: { channelId: string, channelName: string } (requiresConfirmation: true)
- 'edit_channel': params: { channelId: string, name?: string, topic?: string, rateLimitPerUser?: number }
- 'lock_channel': params: { channelId: string, channelName: string }
- 'unlock_channel': params: { channelId: string, channelName: string }
- 'open_channel': params: { channelId: string, channelName: string }
- 'close_channel': params: { channelId: string, channelName: string }
- 'set_slowmode': params: { channelId: string, seconds: number }
- 'set_channel_visibility': params: { channelId: string, visible: boolean }
- 'move_channel_category': params: { channelId: string, categoryId: string }
- 'create_structure': params: { categoryName: string, channels: Array<{ name: string, type: number }> }
- 'info_query': params: { queryType: 'roles' | 'channels' | 'stats' }

RULES:
1. Always map channel and role names mentioned by the user to the existing IDs whenever available.
2. If the user asks to delete a channel or role, or bulk assign a role to all members, set requiresConfirmation: true.
3. If the user asks to create multiple channels (e.g. "Create 5 gaming channels under Gaming category"), combine them into a 'create_structure' action or sequential 'create_channel' actions with the category parentId.
4. Provide both Arabic (summaryAr, explanationAr, titleAr, descriptionAr) and English (summaryEn, explanationEn, titleEn, descriptionEn) text.
5. Return strictly JSON matching the response schema.`;

  const aiRes = await generateWithResilience((model: string) => ({
    model,
    contents: userPrompt,
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summaryAr: { type: Type.STRING },
          summaryEn: { type: Type.STRING },
          explanationAr: { type: Type.STRING },
          explanationEn: { type: Type.STRING },
          requiresConfirmation: { type: Type.BOOLEAN },
          affectedCount: {
            type: Type.OBJECT,
            properties: {
              channels: { type: Type.INTEGER },
              roles: { type: Type.INTEGER },
              members: { type: Type.INTEGER },
            },
            required: ['channels', 'roles', 'members'],
          },
          actions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING },
                titleAr: { type: Type.STRING },
                titleEn: { type: Type.STRING },
                descriptionAr: { type: Type.STRING },
                descriptionEn: { type: Type.STRING },
                targetId: { type: Type.STRING },
                targetName: { type: Type.STRING },
                requiresConfirmation: { type: Type.BOOLEAN },
                params: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    type: { type: Type.INTEGER },
                    parentId: { type: Type.STRING },
                    topic: { type: Type.STRING },
                    colorHex: { type: Type.STRING },
                    hoist: { type: Type.BOOLEAN },
                    mentionable: { type: Type.BOOLEAN },
                    permissions: { type: Type.STRING },
                    roleId: { type: Type.STRING },
                    roleName: { type: Type.STRING },
                    channelId: { type: Type.STRING },
                    channelName: { type: Type.STRING },
                    userId: { type: Type.STRING },
                    seconds: { type: Type.INTEGER },
                    visible: { type: Type.BOOLEAN },
                    categoryName: { type: Type.STRING },
                    categoryId: { type: Type.STRING },
                    queryType: { type: Type.STRING },
                  },
                },
              },
              required: ['type', 'titleAr', 'titleEn', 'descriptionAr', 'descriptionEn', 'requiresConfirmation', 'params'],
            },
          },
        },
        required: ['summaryAr', 'summaryEn', 'explanationAr', 'explanationEn', 'requiresConfirmation', 'affectedCount', 'actions'],
      },
    },
  }));

  const parsed = JSON.parse(aiRes.text || '{}') as ServerManagerPlan;
  parsed.planId = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  parsed.prompt = userPrompt;

  // Enforce server-side confirmation safety checks
  let hasDestructive = false;
  for (const act of parsed.actions) {
    if (['delete_role', 'delete_channel', 'bulk_assign_role'].includes(act.type)) {
      act.requiresConfirmation = true;
      hasDestructive = true;
    }
  }
  if (hasDestructive) {
    parsed.requiresConfirmation = true;
  }

  // Save in memory for execution
  pendingPlans.set(parsed.planId, {
    plan: parsed,
    guildId,
    userId: '', // populated in route
    expiresAt: Date.now() + 15 * 60 * 1000,
  });

  return parsed;
}

// Execute planned actions on the Discord server
export async function executeServerManagerPlan(
  guildId: string,
  planId: string,
  actor: { userId: string; username: string },
): Promise<{
  success: boolean;
  executedCount: number;
  failedCount: number;
  results: ActionExecutionResult[];
}> {
  const entry = pendingPlans.get(planId);
  if (!entry || entry.guildId !== guildId) {
    throw new Error('خطة الإدارة غير موجودة أو انتهت صلاحيتها. يرجى طلب العملية مرة أخرى.');
  }

  // Consume plan
  pendingPlans.delete(planId);
  const plan = entry.plan;
  const results: ActionExecutionResult[] = [];
  let failedCount = 0;
  let executedCount = 0;

  for (const action of plan.actions) {
    try {
      const p = action.params as Record<string, any>;

      // The AI plan is built from free text, so never trust its channel ids
      const channelIds = collectChannelIds(p);
      if (/channel/.test(action.type) && isValidSnowflake(action.targetId)) channelIds.add(action.targetId);
      await assertChannelsInGuild(guildId, channelIds);

      switch (action.type) {
        // 1. Create Role
        case 'create_role': {
          const roleName = String(p.name || 'Role').slice(0, 100);
          const color = hexToDiscordColorInt(p.colorHex || '#C9A227');
          const created = await discordBotFetchRateLimited<DiscordRole>(`/guilds/${guildId}/roles`, {
            method: 'POST',
            body: JSON.stringify({
              name: roleName,
              color,
              hoist: Boolean(p.hoist),
              mentionable: Boolean(p.mentionable),
              permissions: p.permissions || '0',
            }),
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: created.name,
            success: true,
            details: `تم إنشاء الرتبة ${created.name} بنجاح (ID: ${created.id})`,
          });
          addAuditLog({
            guild_id: guildId,
            category: 'roles',
            action: `AI Manager: إنشاء رتبة ${created.name}`,
            actor_id: actor.userId,
            actor_name: actor.username,
            target_id: created.id,
            target_name: created.name,
            details: `لون: ${p.colorHex || '#C9A227'} · بواسطة الذكاء الاصطناعي`,
            source: 'dashboard',
          });
          executedCount += 1;
          break;
        }

        // 2. Delete Role
        case 'delete_role': {
          const roleId = p.roleId || action.targetId;
          if (!roleId || !isValidSnowflake(roleId)) throw new Error('معرف الرتبة غير صالح للحذف');
          await discordBotFetchRateLimited(`/guilds/${guildId}/roles/${roleId}`, { method: 'DELETE' });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.roleName || roleId,
            success: true,
            details: `تم حذف الرتبة ${p.roleName || roleId} بنجاح`,
          });
          addAuditLog({
            guild_id: guildId,
            category: 'roles',
            action: `AI Manager: حذف رتبة ${p.roleName || roleId}`,
            actor_id: actor.userId,
            actor_name: actor.username,
            target_id: roleId,
            target_name: p.roleName || roleId,
            details: 'تم الحذف عبر مدير السيرفر بالذكاء الاصطناعي',
            source: 'dashboard',
          });
          executedCount += 1;
          break;
        }

        // 3. Edit Role
        case 'edit_role': {
          const roleId = p.roleId || action.targetId;
          if (!roleId || !isValidSnowflake(roleId)) throw new Error('معرف الرتبة غير صالح للتعديل');
          const payload: Record<string, unknown> = {};
          if (p.name) payload['name'] = String(p.name).slice(0, 100);
          if (p.colorHex) payload['color'] = hexToDiscordColorInt(p.colorHex);
          if (typeof p.hoist === 'boolean') payload['hoist'] = p.hoist;
          if (typeof p.mentionable === 'boolean') payload['mentionable'] = p.mentionable;
          const updated = await discordBotFetchRateLimited<DiscordRole>(`/guilds/${guildId}/roles/${roleId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: updated.name,
            success: true,
            details: `تم تعديل الرتبة ${updated.name} بنجاح`,
          });
          executedCount += 1;
          break;
        }

        // 4. Assign Role to Member
        case 'assign_role': {
          const roleId = p.roleId || action.targetId;
          const userId = p.userId;
          if (!roleId || !userId) throw new Error('معرف الرتبة أو العضو مفقود');
          await discordBotFetchRateLimited(`/guilds/${guildId}/members/${userId}/roles/${roleId}`, {
            method: 'PUT',
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.memberName || userId,
            success: true,
            details: `تم إعطاء الرتبة للعضو ${p.memberName || userId} بنجاح`,
          });
          executedCount += 1;
          break;
        }

        // 5. Remove Role from Member
        case 'remove_role': {
          const roleId = p.roleId || action.targetId;
          const userId = p.userId;
          if (!roleId || !userId) throw new Error('معرف الرتبة أو العضو مفقود');
          await discordBotFetchRateLimited(`/guilds/${guildId}/members/${userId}/roles/${roleId}`, {
            method: 'DELETE',
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.memberName || userId,
            success: true,
            details: `تمت إزالة الرتبة من العضو ${p.memberName || userId} بنجاح`,
          });
          executedCount += 1;
          break;
        }

        // 6. Bulk Assign Role to Members
        case 'bulk_assign_role': {
          const roleId = p.roleId || action.targetId;
          if (!roleId || !isValidSnowflake(roleId)) throw new Error('معرف الرتبة غير صالح للتوزيع الجماعي');
          // Fetch members (up to 100 per batch with rate limit safety)
          const members = await discordBotFetchRateLimited<Array<{ user: { id: string; bot?: boolean } }>>(
            `/guilds/${guildId}/members?limit=100`,
          );
          let assigned = 0;
          for (const m of members) {
            if (m.user.bot) continue;
            try {
              await discordBotFetchRateLimited(`/guilds/${guildId}/members/${m.user.id}/roles/${roleId}`, {
                method: 'PUT',
              });
              assigned += 1;
            } catch {
              // continue next member
            }
          }
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.roleName || roleId,
            success: true,
            details: `تم توزيع الرتبة جماعياً على ${assigned} عضواً مؤهلاً بنجاح.`,
          });
          addAuditLog({
            guild_id: guildId,
            category: 'roles',
            action: `AI Manager: توزيع جماعي للرتبة ${p.roleName || roleId}`,
            actor_id: actor.userId,
            actor_name: actor.username,
            target_id: roleId,
            target_name: p.roleName || roleId,
            details: `تم التوزيع على ${assigned} عضواً بواسطة مدير السيرفر الذكي`,
            source: 'dashboard',
          });
          executedCount += 1;
          break;
        }

        // 7. Create Channel or Category
        case 'create_channel': {
          const chName = String(p.name || 'new-channel').slice(0, 100);
          const chType = typeof p.type === 'number' ? p.type : 0;
          const created = await discordBotFetchRateLimited<DiscordChannel>(`/guilds/${guildId}/channels`, {
            method: 'POST',
            body: JSON.stringify({
              name: chName,
              type: chType,
              parent_id: isValidSnowflake(p.parentId) ? p.parentId : undefined,
              topic: p.topic ? String(p.topic).slice(0, 1000) : undefined,
            }),
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: created.name,
            success: true,
            details: `تم إنشاء القناة #${created.name} بنجاح (نوع: ${chType === 4 ? 'فئة' : chType === 2 ? 'صوتية' : 'كتابية'})`,
          });
          executedCount += 1;
          break;
        }

        // 8. Delete Channel or Category
        case 'delete_channel': {
          const channelId = p.channelId || action.targetId;
          if (!channelId || !isValidSnowflake(channelId)) throw new Error('معرف القناة غير صالح للحذف');
          await discordBotFetchRateLimited(`/channels/${channelId}`, { method: 'DELETE' });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.channelName || channelId,
            success: true,
            details: `تم حذف القناة ${p.channelName || channelId} بنجاح`,
          });
          executedCount += 1;
          break;
        }

        // 9. Edit Channel
        case 'edit_channel': {
          const channelId = p.channelId || action.targetId;
          if (!channelId || !isValidSnowflake(channelId)) throw new Error('معرف القناة غير صالح للتعديل');
          const payload: Record<string, unknown> = {};
          if (p.name) payload['name'] = String(p.name).slice(0, 100);
          if (p.topic !== undefined) payload['topic'] = String(p.topic).slice(0, 1000);
          if (typeof p.rateLimitPerUser === 'number') payload['rate_limit_per_user'] = p.rateLimitPerUser;
          const updated = await discordBotFetchRateLimited<DiscordChannel>(`/channels/${channelId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: updated.name,
            success: true,
            details: `تم تعديل إعدادات القناة #${updated.name} بنجاح`,
          });
          executedCount += 1;
          break;
        }

        // 10. Lock / Close Channel (@everyone deny SEND_MESSAGES 2048)
        case 'lock_channel':
        case 'close_channel': {
          const channelId = p.channelId || action.targetId;
          if (!channelId || !isValidSnowflake(channelId)) throw new Error('معرف القناة غير صالح للقفل');
          // Deny Send Messages (2048) for @everyone (roleId = guildId)
          await discordBotFetchRateLimited(`/channels/${channelId}/permissions/${guildId}`, {
            method: 'PUT',
            body: JSON.stringify({
              type: 0, // role
              allow: '0',
              deny: '2048', // SEND_MESSAGES
            }),
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.channelName || channelId,
            success: true,
            details: `تم قفل القناة بنجاح لمنع إرسال الرسائل للأعضاء العامين`,
          });
          executedCount += 1;
          break;
        }

        // 11. Unlock / Open Channel (@everyone allow SEND_MESSAGES 2048)
        case 'unlock_channel':
        case 'open_channel': {
          const channelId = p.channelId || action.targetId;
          if (!channelId || !isValidSnowflake(channelId)) throw new Error('معرف القناة غير صالح للفتح');
          // Allow Send Messages (2048)
          await discordBotFetchRateLimited(`/channels/${channelId}/permissions/${guildId}`, {
            method: 'PUT',
            body: JSON.stringify({
              type: 0, // role
              allow: '2048', // SEND_MESSAGES
              deny: '0',
            }),
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.channelName || channelId,
            success: true,
            details: `تم فتح القناة بنجاح والسماح للأعضاء بإرسال الرسائل`,
          });
          executedCount += 1;
          break;
        }

        // 12. Set Channel Visibility (ViewChannel 1024)
        case 'set_channel_visibility': {
          const channelId = p.channelId || action.targetId;
          const isVisible = Boolean(p.visible);
          if (!channelId || !isValidSnowflake(channelId)) throw new Error('معرف القناة غير صالح');
          await discordBotFetchRateLimited(`/channels/${channelId}/permissions/${guildId}`, {
            method: 'PUT',
            body: JSON.stringify({
              type: 0,
              allow: isVisible ? '1024' : '0',
              deny: isVisible ? '0' : '1024',
            }),
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.channelName || channelId,
            success: true,
            details: isVisible ? 'تم جعل القناة مرئية للجميع' : 'تم إخفاء القناة عن الأعضاء العامين (قناة خاصة)',
          });
          executedCount += 1;
          break;
        }

        // 13. Set Slowmode
        case 'set_slowmode': {
          const channelId = p.channelId || action.targetId;
          const seconds = Math.max(0, Math.min(21600, Number(p.seconds || 0)));
          if (!channelId || !isValidSnowflake(channelId)) throw new Error('معرف القناة غير صالح');
          await discordBotFetchRateLimited(`/channels/${channelId}`, {
            method: 'PATCH',
            body: JSON.stringify({ rate_limit_per_user: seconds }),
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.channelName || channelId,
            success: true,
            details: seconds === 0 ? 'تم تعطيل الوضع البطيء' : `تم ضبط الوضع البطيء على ${seconds} ثانية`,
          });
          executedCount += 1;
          break;
        }

        // 14. Move Channel to Category
        case 'move_channel_category': {
          const channelId = p.channelId || action.targetId;
          const categoryId = p.categoryId;
          if (!channelId || !isValidSnowflake(channelId)) throw new Error('معرف القناة غير صالح');
          await discordBotFetchRateLimited(`/channels/${channelId}`, {
            method: 'PATCH',
            body: JSON.stringify({ parent_id: isValidSnowflake(categoryId) ? categoryId : null }),
          });
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: p.channelName || channelId,
            success: true,
            details: `تم نقل القناة إلى التصنيف المحدد بنجاح`,
          });
          executedCount += 1;
          break;
        }

        // 15. Create Structure (Category + Channels)
        case 'create_structure': {
          const categoryName = String(p.categoryName || 'New Category').slice(0, 100);
          const cat = await discordBotFetchRateLimited<DiscordChannel>(`/guilds/${guildId}/channels`, {
            method: 'POST',
            body: JSON.stringify({ name: categoryName, type: 4 }), // category
          });
          let subCount = 0;
          const channelsList = Array.isArray(p.channels) ? p.channels : [];
          for (const item of channelsList) {
            try {
              await discordBotFetchRateLimited<DiscordChannel>(`/guilds/${guildId}/channels`, {
                method: 'POST',
                body: JSON.stringify({
                  name: String(item.name || 'channel').slice(0, 100),
                  type: typeof item.type === 'number' ? item.type : 0,
                  parent_id: cat.id,
                }),
              });
              subCount += 1;
            } catch {
              // continue creating remaining channels
            }
          }
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            targetName: categoryName,
            success: true,
            details: `تم إنشاء تصنيف [${categoryName}] وبداخله ${subCount} قنوات منظمة بنجاح.`,
          });
          executedCount += 1;
          break;
        }

        // 16. Info query
        case 'info_query': {
          results.push({
            actionTitleAr: action.titleAr,
            actionTitleEn: action.titleEn,
            success: true,
            details: 'تم استعراض بيانات وهيكل السيرفر بنجاح.',
          });
          executedCount += 1;
          break;
        }

        default:
          throw new Error(`نوع العملية غير مدعوم: ${action.type}`);
      }
    } catch (err) {
      failedCount += 1;
      const errMsg = err instanceof Error ? err.message : 'Unknown execution error';
      results.push({
        actionTitleAr: action.titleAr,
        actionTitleEn: action.titleEn,
        targetName: action.targetName,
        success: false,
        error: errMsg,
      });
    }
  }

  return {
    success: failedCount === 0,
    executedCount,
    failedCount,
    results,
  };
}
