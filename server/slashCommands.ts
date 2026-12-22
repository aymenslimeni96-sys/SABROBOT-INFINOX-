import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type Client,
  type GuildMember,
  type TextChannel,
} from 'discord.js';
import {
  addAuditLog,
  db,
  getGuildSettings,
  getLogConfig,
  getProtectionConfig,
} from './db.ts';
import {
  adjustMemberWallet,
  createGiveawayRecord,
  createReviewRecord,
  createSuggestionRecord,
  createWarning,
  getEconomyConfig,
  getOrCreateWallet,
  getReviewConfig,
  getSuggestionConfig,
  listCustomCommands,
  listEconomyShopItems,
  listLeaderboard,
  listStoreProducts,
  listWarnings,
  recordDailyActivity,
  xpRequiredForLevel,
} from './dbExtra.ts';
import { hexToDiscordColorInt } from './discordApi.ts';
import { recordCommandExecution } from './botDiagnostics.ts';

export const SLASH_COMMANDS_JSON = [
  // ===== العامة والمعلومات =====
  new SlashCommandBuilder()
    .setName('help')
    .setDescription('عرض جميع أوامر SABROBOT المتاحة في السيرفر'),

  new SlashCommandBuilder()
    .setName('vip')
    .setDescription('عرض جميع أوامر ومميزات SABROBOT VIP الملكية الكاملة'),

  new SlashCommandBuilder()
    .setName('hackers')
    .setDescription('فحص حالة زر ونظام مكافحة الهكرز وحماية القنوات الفورية من التخريب'),

  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('فحص سرعة استجابة البوت وحالة الاتصال'),

  new SlashCommandBuilder()
    .setName('server')
    .setDescription('عرض معلومات وإحصائيات السيرفر الكاملة'),

  new SlashCommandBuilder()
    .setName('user')
    .setDescription('عرض ملف عضو: الرتب، تاريخ الانضمام، المستوى والرصيد')
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المطلوب (اتركه فارغاً لعرض ملفك)').setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('عرض الصورة الشخصية للعضو بدقة عالية')
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المطلوب').setRequired(false),
    ),

  // ===== الاقتصاد والمستويات والمتجر =====
  new SlashCommandBuilder()
    .setName('rank')
    .setDescription('عرض مستواك ونقاط الخبرة XP وتقدمك للمستوى التالي')
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المطلوب').setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('balance')
    .setDescription('عرض رصيدك الحالي من عملة السيرفر')
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المطلوب').setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('daily')
    .setDescription('استلام المكافأة اليومية من عملة السيرفر (كل 24 ساعة)'),

  new SlashCommandBuilder()
    .setName('pay')
    .setDescription('تحويل مبلغ من رصيدك إلى عضو آخر')
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المستلم').setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt.setName('amount').setDescription('المبلغ المطلوب تحويله').setMinValue(1).setMaxValue(1_000_000).setRequired(true),
    ),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('عرض قائمة أعلى 10 أعضاء في السيرفر')
    .addStringOption((opt) =>
      opt
        .setName('type')
        .setDescription('الترتيب حسب نقاط الخبرة أو الرصيد')
        .setRequired(false)
        .addChoices(
          { name: 'المستويات والخبرة (XP)', value: 'xp' },
          { name: 'الأغنى رصيداً', value: 'balance' },
        ),
    ),

  new SlashCommandBuilder()
    .setName('shop')
    .setDescription('عرض عناصر متجر النقاط الداخلي'),

  new SlashCommandBuilder()
    .setName('buy')
    .setDescription('شراء عنصر من متجر النقاط الداخلي باستخدام رقمه')
    .addIntegerOption((opt) =>
      opt.setName('item_id').setDescription('رقم العنصر في المتجر (#ID)').setMinValue(1).setRequired(true),
    ),

  new SlashCommandBuilder()
    .setName('store')
    .setDescription('عرض منتجات متجر السيرفر النشطة والأسعار والمخزون'),

  // ===== التفاعل والمجتمع =====
  new SlashCommandBuilder()
    .setName('suggest')
    .setDescription('إرسال اقتراح جديد إلى قناة الاقتراحات للتصويت')
    .addStringOption((opt) =>
      opt.setName('idea').setDescription('نص الاقتراح').setMinLength(3).setMaxLength(1000).setRequired(true),
    ),

  new SlashCommandBuilder()
    .setName('rate')
    .setDescription('إرسال تقييم للسيرفر من 1 إلى 5 نجوم')
    .addIntegerOption((opt) =>
      opt.setName('stars').setDescription('عدد النجوم (1 إلى 5)').setMinValue(1).setMaxValue(5).setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('comment').setDescription('تعليقك حول السيرفر').setMaxLength(500).setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('بدء سحب (Giveaway) جديد مع زر اشتراك وسحب تلقائي')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((opt) =>
      opt.setName('prize').setDescription('اسم الجائزة').setMinLength(2).setMaxLength(150).setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt.setName('minutes').setDescription('مدة السحب بالدقائق').setMinValue(1).setMaxValue(43200).setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt.setName('winners').setDescription('عدد الفائزين (افتراضياً 1)').setMinValue(1).setMaxValue(20).setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('poll')
    .setDescription('إنشاء تصويت منظم بأزرار ردود فعل تلقائية')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((opt) =>
      opt.setName('question').setDescription('سؤال التصويت').setMinLength(3).setMaxLength(300).setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('option1').setDescription('الخيار الأول').setMaxLength(150).setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('option2').setDescription('الخيار الثاني').setMaxLength(150).setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('option3').setDescription('الخيار الثالث (اختياري)').setMaxLength(150).setRequired(false),
    )
    .addStringOption((opt) =>
      opt.setName('option4').setDescription('الخيار الرابع (اختياري)').setMaxLength(150).setRequired(false),
    ),

  // ===== الإدارة والإشراف =====
  new SlashCommandBuilder()
    .setName('clear')
    .setDescription('حذف عدد محدد من الرسائل الأخيرة في القناة')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((opt) =>
      opt.setName('count').setDescription('عدد الرسائل (من 1 إلى 100)').setMinValue(1).setMaxValue(100).setRequired(true),
    ),

  new SlashCommandBuilder()
    .setName('warn')
    .setDescription('إعطاء تحذير رسمي لعضو وحفظه في السجل')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المستهدف').setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('reason').setDescription('سبب التحذير').setMinLength(2).setMaxLength(400).setRequired(true),
    ),

  new SlashCommandBuilder()
    .setName('warnings')
    .setDescription('عرض سجل التحذيرات المسجلة على عضو')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المطلوب فحصه').setRequired(true),
    ),

  new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('إسكات عضو مؤقتاً ومنعه من الكتابة والتحدث')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المستهدف').setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt.setName('minutes').setDescription('المدة بالدقائق (حتى 28 يوماً)').setMinValue(1).setMaxValue(40320).setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('reason').setDescription('سبب الإسكات').setMaxLength(300).setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('untimeout')
    .setDescription('إزالة الإسكات المؤقت عن عضو')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المستهدف').setRequired(true),
    ),

  new SlashCommandBuilder()
    .setName('kick')
    .setDescription('طرد عضو من السيرفر')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المستهدف').setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('reason').setDescription('سبب الطرد').setMaxLength(300).setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('حظر عضو من السيرفر بشكل نهائي')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((opt) =>
      opt.setName('member').setDescription('العضو المستهدف').setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('reason').setDescription('سبب الحظر').setMaxLength(300).setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('lock')
    .setDescription('قفل القناة ومنع الأعضاء من إرسال الرسائل')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('القناة المطلوب قفلها (افتراضياً القناة الحالية)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('إعادة فتح القناة والسماح للأعضاء بالكتابة')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('القناة المطلوب فتحها (افتراضياً القناة الحالية)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('slowmode')
    .setDescription('تفعيل أو تعطيل الوضع البطيء للكتابة في القناة')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addIntegerOption((opt) =>
      opt
        .setName('seconds')
        .setDescription('المهلة بالثواني بين كل رسالة (0 لإلغاء الوضع البطيء)')
        .setMinValue(0)
        .setMaxValue(21600)
        .setRequired(true),
    )
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('القناة المستهدفة (افتراضياً القناة الحالية)')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('embed')
    .setDescription('إرسال رسالة منسقة (Embed) احترافية عبر البوت')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((opt) =>
      opt.setName('title').setDescription('عنوان الرسالة').setMaxLength(200).setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('description').setDescription('محتوى الرسالة').setMaxLength(2000).setRequired(true),
    )
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('القناة المستهدفة (افتراضياً القناة الحالية)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false),
    )
    .addStringOption((opt) =>
      opt.setName('color').setDescription('لون الإطار بصيغة Hex مثل #C9A227').setMaxLength(7).setRequired(false),
    ),

  new SlashCommandBuilder()
    .setName('say')
    .setDescription('إرسال رسالة نصية مباشرة باسم البوت')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((opt) =>
      opt.setName('message').setDescription('نص الرسالة').setMinLength(1).setMaxLength(1800).setRequired(true),
    )
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('القناة المستهدفة (افتراضياً القناة الحالية)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false),
    ),
].map((cmd) => cmd.toJSON());

export function buildVipActionRow(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setLabel('لوحة التحكم الملكية')
      .setStyle(ButtonStyle.Link)
      .setURL('https://sabrobot-discord-bot.ai.studio/dashboard')
      .setEmoji('👑'),
    new ButtonBuilder()
      .setLabel('سيرفر الدعم والمجتمع')
      .setStyle(ButtonStyle.Link)
      .setURL('https://discord.gg/pSn3UapGA')
      .setEmoji('💬'),
    new ButtonBuilder()
      .setLabel('دعوة البوت')
      .setStyle(ButtonStyle.Link)
      .setURL(
        `https://discord.com/oauth2/authorize?client_id=${process.env.DISCORD_CLIENT_ID?.trim() || '1582869898319757497'}&permissions=8&scope=bot%20applications.commands`,
      )
      .setEmoji('🤖'),
  );
}

export function buildHelpEmbed(guildId: string, isVip = false): EmbedBuilder {
  const settings = getGuildSettings(guildId);
  const eco = getEconomyConfig(guildId);
  const prefix = settings.prefix || '!';
  const customCmds = listCustomCommands(guildId).filter((c) => c.enabled === 1);

  const generalCmds = [
    '• `/vip` — عرض جميع أوامر ومميزات VIP الفاخرة',
    '• `/help` — عرض قائمة الأوامر الكاملة',
    '• `/ping` — فحص سرعة استجابة البوت وحالة الاتصال',
    '• `/server` — معلومات وإحصائيات السيرفر الكاملة',
    '• `/user [member]` — ملف العضو ورتبه ونقاطه',
    '• `/avatar [member]` — صورة العضو بدقة عالية',
  ].join('\n');

  const economyCmds = [
    '• `/rank [member]` — المستوى ونقاط الخبرة XP',
    '• `/balance [member]` — رصيد ' + eco.currency_name,
    '• `/daily` — المكافأة اليومية (كل 24 ساعة)',
    '• `/pay <member> <amount>` — تحويل عملات لعضو',
    '• `/leaderboard [type]` — قائمة المتصدرين',
    '• `/shop` و `/buy <id>` — متجر النقاط والشراء',
    '• `/store` — عرض منتجات متجر السيرفر',
  ].join('\n');

  const communityCmds = [
    '• `/suggest <idea>` — إرسال اقتراح للتصويت',
    '• `/rate <1-5> [comment]` — إرسال تقييم للسيرفر',
    '• `/giveaway <prize> <minutes>` — بدء سحب هدايا',
    '• `/poll <question> ...` — إنشاء تصويت فوري',
  ].join('\n');

  const modCmds = [
    '• `/clear <count>` — مسح الرسائل (1-100)',
    '• `/warn` و `/warnings` — التحذيرات وسجلها',
    '• `/timeout` و `/untimeout` — الإسكات المؤقت',
    '• `/kick` و `/ban` — الطرد والحظر الإداري',
    '• `/lock` و `/unlock` — قفل وفتح القناة',
    '• `/slowmode <seconds>` — ضبط الوضع البطيء',
    '• `/embed` و `/say` — الإرسال المنسق باسم البوت',
  ].join('\n');

  const antiHackersCmds = [
    '• **حماية القنوات الفورية:** إذا حذف مخرب قناة، يستعيدها البوت فوراً بنفس الاسم والصلاحيات!',
    '• **عقاب المخربين:** سحب رتب المخرب تلقائياً وعزله بالتايم آوت فوراً مهما كانت رتبته.',
    '• **أوامر الشات السريع:** اكتب `اوامر` أو `الاوامر` أو `/vip` بالشات العام مباشرة.',
  ].join('\n');

  const embed = new EmbedBuilder()
    .setColor(hexToDiscordColorInt(settings.embed_color || '#C9A227'))
    .setTitle(isVip ? '👑 قائمة أوامر ومميزات SABROBOT VIP الملكية' : 'قائمة أوامر SABROBOT الشاملة')
    .setDescription(
      `اكتب \`/\` في الشات لاختيار أي أمر سلاش، أو اكتب \`اوامر\` في الشات العام مباشرة، أو استخدم البادئة النصية \`${prefix}\`.`,
    )
    .addFields(
      { name: '🛡️ درع مكافحة الهكرز والحماية الفورية', value: antiHackersCmds },
      { name: '⭐ الأوامر العامة والمعلومات', value: generalCmds },
      { name: '💰 الاقتصاد والمستويات والمتجر', value: economyCmds },
      { name: '🎉 التفاعل والمجتمع والسحوبات', value: communityCmds },
      { name: '🔨 الإدارة والإشراف والقفل', value: modCmds },
    )
    .setFooter({ text: 'SABROBOT VIP · نظام مكافحة الهكرز والحماية الملكية 🛡️' })
    .setTimestamp();

  if (customCmds.length > 0) {
    const customLines = customCmds
      .slice(0, 12)
      .map((c) => `• \`${prefix}${c.command_name}\`${c.description ? ` — ${c.description}` : ''}`)
      .join('\n');
    const suffix = customCmds.length > 12 ? `\n...وغيرها (${customCmds.length - 12} أوامر إضافية)` : '';
    embed.addFields({
      name: 'الأوامر المخصصة في السيرفر',
      value: `${customLines}${suffix}`.slice(0, 1024),
    });
  }

  return embed;
}

function formatDuration(ms: number | null): string {
  if (!ms || ms < 0) return 'غير متاح';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}ي`);
  if (hours > 0) parts.push(`${hours}س`);
  if (mins > 0) parts.push(`${mins}د`);
  parts.push(`${secs}ث`);
  return parts.join(' ');
}

export async function handleSlashCommand(
  interaction: ChatInputCommandInteraction,
  client: Client,
  botStartedAt: number | null,
  sendLogToChannel: (
    guildId: string,
    channelId: string,
    title: string,
    description: string,
    colorHex?: string,
  ) => Promise<void>,
): Promise<void> {
  if (!interaction.guild) return;

  const guild = interaction.guild;
  const guildId = guild.id;
  const settings = getGuildSettings(guildId);
  const eco = getEconomyConfig(guildId);
  const logCfg = getLogConfig(guildId);
  const embedColor = hexToDiscordColorInt(settings.embed_color);

  recordDailyActivity(guildId, 'commands_count', 1);

  const cmd = interaction.commandName;

  try {
    // 1. /help & /vip
    if (cmd === 'help' || cmd === 'vip') {
      const isVip = cmd === 'vip';
      await interaction.reply({
        embeds: [buildHelpEmbed(guildId, isVip)],
        components: [buildVipActionRow()],
      });
      return;
    }

    // 1.1 /hackers
    if (cmd === 'hackers') {
      const protection = getProtectionConfig(guildId);
      const isLive = protection.anti_hackers_enabled !== 0 || protection.anti_nuke_enabled !== 0;
      const embed = new EmbedBuilder()
        .setColor(hexToDiscordColorInt(settings.embed_color || '#C9A227'))
        .setTitle('🛡️ حالة زر ونظام مكافحة الهكرز | SABROBOT Anti-Hackers')
        .setDescription(
          `**حالة الدرع الحالي:** ${isLive ? '🟢 **شغال ونشط 100% (السيرفر محمي بالكامل)**' : '🔴 **معطل**'}\n\n` +
          `• **حماية القنوات:** إذا قام أي مخرب بحذف قناة يتم استعادتها فوراً بنفس الاسم والصلاحيات والتصنيف والمكان!\n` +
          `• **عقاب المخربين:** يتم سحب جميع رتب المخرب فوراً وعزله بالتايم آوت 28 يوماً حتى لو كانت رتبته عالية!\n` +
          `• **إشعار فوري:** إرسال رسالة تنبيه طارئة لمالك السيرفر في الخاص فور وقوع أي محاولة تخريب.`
        )
        .setFooter({ text: 'SABROBOT Anti-Hackers & Anti-Nuke Shield 🛡️' })
        .setTimestamp();
      await interaction.reply({ embeds: [embed], components: [buildVipActionRow()] });
      return;
    }

    // 2. /ping
    if (cmd === 'ping') {
      const uptime = botStartedAt ? formatDuration(Date.now() - botStartedAt) : 'لحظات';
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle('حالة اتصال SABROBOT')
        .addFields(
          { name: 'سرعة الاستجابة (Ping)', value: `\`${client.ws.ping}ms\``, inline: true },
          { name: 'مدة التشغيل', value: `\`${uptime}\``, inline: true },
          { name: 'السيرفرات المتصلة', value: `\`${client.guilds.cache.size}\``, inline: true },
        )
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
      return;
    }

    // 3. /server
    if (cmd === 'server') {
      const textChannels = guild.channels.cache.filter((c) => c.type === ChannelType.GuildText).size;
      const voiceChannels = guild.channels.cache.filter((c) => c.type === ChannelType.GuildVoice).size;
      const rolesCount = guild.roles.cache.size;
      const createdTs = Math.floor(guild.createdTimestamp / 1000);
      const boostTier = guild.premiumTier;
      const boostCount = guild.premiumSubscriptionCount ?? 0;

      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(guild.name)
        .setThumbnail(guild.iconURL({ size: 256 }) || null)
        .addFields(
          { name: 'المالك', value: `<@${guild.ownerId}>`, inline: true },
          { name: 'الأعضاء', value: `${guild.memberCount}`, inline: true },
          { name: 'الرتب', value: `${rolesCount}`, inline: true },
          { name: 'القنوات النصية / الصوتية', value: `${textChannels} نصية · ${voiceChannels} صوتية`, inline: true },
          { name: 'التعزيزات (Boost)', value: `المستوى ${boostTier} (${boostCount})`, inline: true },
          { name: 'تاريخ الإنشاء', value: `<t:${createdTs}:D>`, inline: true },
        )
        .setFooter({ text: `ID: ${guild.id}` })
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
      return;
    }

    // 4. /user
    if (cmd === 'user') {
      const targetUser = interaction.options.getUser('member') || interaction.user;
      const targetMember = await guild.members.fetch(targetUser.id).catch(() => null);
      const wallet = getOrCreateWallet(guildId, targetUser.id, targetUser.username);
      const createdTs = Math.floor(targetUser.createdTimestamp / 1000);
      const joinedTs = targetMember?.joinedTimestamp ? Math.floor(targetMember.joinedTimestamp / 1000) : null;
      const rolesList = targetMember
        ? targetMember.roles.cache
            .filter((r) => r.id !== guild.id)
            .sort((a, b) => b.position - a.position)
            .first(8)
            .map((r) => `<@&${r.id}>`)
            .join(' ') || 'لا توجد رتب'
        : 'غير متواجد في السيرفر';

      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(targetUser.globalName || targetUser.username)
        .setThumbnail(targetUser.displayAvatarURL({ size: 256 }))
        .addFields(
          { name: 'المعرف', value: `<@${targetUser.id}>\n\`${targetUser.id}\``, inline: true },
          { name: 'إنشاء الحساب', value: `<t:${createdTs}:R>`, inline: true },
          { name: 'انضمام للسيرفر', value: joinedTs ? `<t:${joinedTs}:R>` : 'غير متاح', inline: true },
          { name: 'المستوى / XP', value: `المستوى ${wallet.level} (${wallet.xp} XP)`, inline: true },
          { name: 'الرصيد', value: `${wallet.balance} ${eco.currency_symbol}`, inline: true },
          { name: 'الرسائل المسجلة', value: `${wallet.messages_count}`, inline: true },
          { name: 'أبرز الرتب', value: rolesList.slice(0, 1000) },
        )
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
      return;
    }

    // 5. /avatar
    if (cmd === 'avatar') {
      const targetUser = interaction.options.getUser('member') || interaction.user;
      const avatarUrl = targetUser.displayAvatarURL({ size: 1024 });
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(`صورة ${targetUser.globalName || targetUser.username}`)
        .setImage(avatarUrl)
        .setDescription(`[رابط التحميل بالحجم الكامل](${avatarUrl})`)
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
      return;
    }

    // 6. /rank
    if (cmd === 'rank') {
      const targetUser = interaction.options.getUser('member') || interaction.user;
      const wallet = getOrCreateWallet(guildId, targetUser.id, targetUser.username);
      const nextXp = xpRequiredForLevel(wallet.level + 1);
      const currentLevelBase = wallet.level <= 1 ? 0 : xpRequiredForLevel(wallet.level);
      const progressPct = Math.min(
        100,
        Math.max(0, Math.round(((wallet.xp - currentLevelBase) / Math.max(1, nextXp - currentLevelBase)) * 100)),
      );
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setAuthor({ name: targetUser.globalName || targetUser.username, iconURL: targetUser.displayAvatarURL() })
        .setTitle(`المستوى ${wallet.level}`)
        .setDescription(
          `نقاط الخبرة: **${wallet.xp} / ${nextXp} XP** (${progressPct}%)\nالرسائل المسجلة: **${wallet.messages_count}**\nالرصيد: **${wallet.balance}** ${eco.currency_symbol}`,
        )
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
      return;
    }

    // 7. /balance
    if (cmd === 'balance') {
      const targetUser = interaction.options.getUser('member') || interaction.user;
      const wallet = getOrCreateWallet(guildId, targetUser.id, targetUser.username);
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(`رصيد ${targetUser.globalName || targetUser.username}`)
        .setDescription(`الرصيد الحالي: **${wallet.balance}** ${eco.currency_symbol} (${eco.currency_name})`)
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
      return;
    }

    // 8. /daily
    if (cmd === 'daily') {
      if (!eco.currency_enabled) {
        await interaction.reply({ content: 'نظام العملة معطّل حالياً في هذا السيرفر.', ephemeral: true });
        return;
      }
      const wallet = getOrCreateWallet(guildId, interaction.user.id, interaction.user.username);
      const cooldown = 24 * 60 * 60 * 1000;
      if (Date.now() - wallet.last_daily_at < cooldown) {
        const nextTs = Math.floor((wallet.last_daily_at + cooldown) / 1000);
        await interaction.reply({
          content: `لقد استلمت مكافأتك اليومية بالفعل. يمكنك الاستلام مجدداً <t:${nextTs}:R>.`,
          ephemeral: true,
        });
        return;
      }
      const updated = adjustMemberWallet(guildId, interaction.user.id, interaction.user.username, eco.daily_reward, 25);
      db.prepare('UPDATE member_wallets SET last_daily_at = ? WHERE guild_id = ? AND user_id = ?').run(
        Date.now(),
        guildId,
        interaction.user.id,
      );
      await interaction.reply({
        content: `تم استلام المكافأة اليومية **+${eco.daily_reward}** ${eco.currency_symbol} و **+25 XP**!\nرصيدك الحالي: **${updated.balance}** ${eco.currency_symbol}.`,
      });
      return;
    }

    // 9. /pay
    if (cmd === 'pay') {
      if (!eco.currency_enabled) {
        await interaction.reply({ content: 'نظام العملة معطّل حالياً في هذا السيرفر.', ephemeral: true });
        return;
      }
      const receiver = interaction.options.getUser('member', true);
      const amount = interaction.options.getInteger('amount', true);
      if (receiver.bot) {
        await interaction.reply({ content: 'لا يمكنك تحويل العملات إلى البوتات.', ephemeral: true });
        return;
      }
      if (receiver.id === interaction.user.id) {
        await interaction.reply({ content: 'لا يمكنك التحويل إلى نفسك.', ephemeral: true });
        return;
      }
      const senderWallet = getOrCreateWallet(guildId, interaction.user.id, interaction.user.username);
      if (senderWallet.balance < amount) {
        await interaction.reply({
          content: `رصيدك غير كافٍ! رصيدك الحالي **${senderWallet.balance}** ${eco.currency_symbol}.`,
          ephemeral: true,
        });
        return;
      }
      adjustMemberWallet(guildId, interaction.user.id, interaction.user.username, -amount, 0);
      const receiverWallet = adjustMemberWallet(guildId, receiver.id, receiver.username, amount, 0);
      await interaction.reply({
        content: `تم تحويل **${amount}** ${eco.currency_symbol} من <@${interaction.user.id}> إلى <@${receiver.id}> بنجاح.\nرصيد المستلم الآن: **${receiverWallet.balance}** ${eco.currency_symbol}.`,
      });
      return;
    }

    // 10. /leaderboard
    if (cmd === 'leaderboard') {
      const sortBy = interaction.options.getString('type') === 'balance' ? 'balance' : 'xp';
      const rows = listLeaderboard(guildId, sortBy).slice(0, 10);
      if (rows.length === 0) {
        await interaction.reply({ content: 'لا توجد بيانات نشاط مسجلة في هذا السيرفر حتى الآن.', ephemeral: true });
        return;
      }
      const lines = rows.map((row, idx) => {
        const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `**#${idx + 1}**`;
        if (sortBy === 'balance') {
          return `${medal} <@${row.user_id}> — **${row.balance}** ${eco.currency_symbol} (المستوى ${row.level})`;
        }
        return `${medal} <@${row.user_id}> — المستوى **${row.level}** (${row.xp} XP)`;
      });
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(sortBy === 'balance' ? `أغنى 10 أعضاء (${eco.currency_name})` : 'أعلى 10 أعضاء في المستويات (XP)')
        .setDescription(lines.join('\n'))
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
      return;
    }

    // 11. /shop
    if (cmd === 'shop') {
      const items = listEconomyShopItems(guildId);
      if (items.length === 0) {
        await interaction.reply({ content: 'متجر النقاط الداخلي فارغ حالياً. يمكن للإدارة إضافة عناصر من لوحة التحكم.', ephemeral: true });
        return;
      }
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(`متجر النقاط — ${guild.name}`)
        .setDescription(
          items
            .slice(0, 15)
            .map(
              (item) =>
                `**#${item.id} — ${item.name}** (${item.price} ${eco.currency_symbol})\n${item.description || 'مكافأة حصرية'}${item.role_id ? ` · الرتبة: <@&${item.role_id}>` : ''}`,
            )
            .join('\n\n')
            .slice(0, 3900),
        )
        .setFooter({ text: 'للشراء استخدم الأمر: /buy item_id:<الرقم>' });
      await interaction.reply({ embeds: [embed] });
      return;
    }

    // 12. /buy
    if (cmd === 'buy') {
      const itemId = interaction.options.getInteger('item_id', true);
      const item = listEconomyShopItems(guildId).find((i) => i.id === itemId);
      if (!item) {
        await interaction.reply({ content: 'لم يتم العثور على عنصر بهذا الرقم في متجر النقاط.', ephemeral: true });
        return;
      }
      const wallet = getOrCreateWallet(guildId, interaction.user.id, interaction.user.username);
      if (wallet.balance < item.price) {
        await interaction.reply({
          content: `رصيدك (${wallet.balance} ${eco.currency_symbol}) غير كافٍ لشراء **${item.name}** (${item.price} ${eco.currency_symbol}).`,
          ephemeral: true,
        });
        return;
      }
      adjustMemberWallet(guildId, interaction.user.id, interaction.user.username, -item.price, 0);
      if (item.stock > 0) {
        db.prepare('UPDATE economy_shop_items SET stock = MAX(0, stock - 1) WHERE id = ?').run(item.id);
      }
      if (item.role_id) {
        const member = await guild.members.fetch(interaction.user.id).catch(() => null);
        if (member) {
          await member.roles.add(item.role_id, `SABROBOT Shop Purchase: ${item.name}`).catch(() => {});
        }
      }
      await interaction.reply({
        content: `تم شراء **${item.name}** بنجاح مقابل **${item.price}** ${eco.currency_symbol}!`,
      });
      return;
    }

    // 13. /store
    if (cmd === 'store') {
      const products = listStoreProducts(guildId).filter((p) => p.active === 1);
      if (products.length === 0) {
        await interaction.reply({ content: 'لا توجد منتجات نشطة في متجر السيرفر حالياً.', ephemeral: true });
        return;
      }
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(`متجر ${guild.name}`)
        .setDescription(
          products
            .slice(0, 12)
            .map(
              (p) =>
                `• **${p.name}** — **${p.price} ${p.currency}** (المتوفر: ${p.stock})\n${p.description ? p.description.slice(0, 120) : 'متاح للطلب عبر لوحة التحكم'}`,
            )
            .join('\n\n')
            .slice(0, 3900),
        )
        .setFooter({ text: 'يمكنك إتمام الطلبات مباشرة عبر لوحة تحكم SABROBOT' })
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
      return;
    }

    // 14. /suggest
    if (cmd === 'suggest') {
      const idea = interaction.options.getString('idea', true).trim();
      const sCfg = getSuggestionConfig(guildId);
      if (!sCfg.enabled || !sCfg.channel_id) {
        await interaction.reply({
          content: 'نظام الاقتراحات غير مفعّل أو لم تُحدد قناة للاقتراحات في لوحة التحكم.',
          ephemeral: true,
        });
        return;
      }
      const ch = guild.channels.cache.get(sCfg.channel_id);
      if (!ch || !ch.isTextBased()) {
        await interaction.reply({ content: 'تعذر الوصول إلى قناة الاقتراحات المحددة.', ephemeral: true });
        return;
      }
      const record = createSuggestionRecord({
        guild_id: guildId,
        channel_id: sCfg.channel_id,
        message_id: null,
        author_id: interaction.user.id,
        author_name: interaction.user.username,
        content: idea,
        status: 'pending',
        admin_note: '',
        upvotes: 0,
        downvotes: 0,
        created_at: Date.now(),
      });
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`sabrobot_suggest_up:${record.id}`).setLabel('موافق (0)').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`sabrobot_suggest_down:${record.id}`).setLabel('معارض (0)').setStyle(ButtonStyle.Secondary),
      );
      const sent = await (ch as TextChannel).send({
        embeds: [
          new EmbedBuilder()
            .setColor(embedColor)
            .setTitle(`اقتراح #${record.id}`)
            .setDescription(idea)
            .addFields({ name: 'الحالة', value: 'قيد المراجعة' })
            .setFooter({ text: `مقدم من ${interaction.user.username}` })
            .setTimestamp(),
        ],
        components: [row],
      });
      db.prepare('UPDATE suggestions SET message_id = ? WHERE id = ?').run(sent.id, record.id);
      await interaction.reply({ content: `تم نشر اقتراحك #${record.id} في <#${sCfg.channel_id}> للتصويت!`, ephemeral: true });
      return;
    }

    // 15. /rate
    if (cmd === 'rate') {
      const rCfg = getReviewConfig(guildId);
      if (!rCfg.enabled) {
        await interaction.reply({ content: 'نظام التقييمات متوقف حالياً في هذا السيرفر.', ephemeral: true });
        return;
      }
      const stars = interaction.options.getInteger('stars', true);
      const comment = interaction.options.getString('comment')?.trim() || 'تقييم ممتاز';
      let msgId: string | null = null;
      if (rCfg.channel_id) {
        const ch = guild.channels.cache.get(rCfg.channel_id);
        if (ch && ch.isTextBased()) {
          const sent = await (ch as TextChannel).send({
            embeds: [
              new EmbedBuilder()
                .setColor(embedColor)
                .setTitle(`تقييم جديد (${'★'.repeat(stars)}${'☆'.repeat(5 - stars)})`)
                .setDescription(comment)
                .setFooter({ text: `بواسطة ${interaction.user.username}` })
                .setTimestamp(),
            ],
          });
          msgId = sent.id;
        }
      }
      createReviewRecord({
        guild_id: guildId,
        author_id: interaction.user.id,
        author_name: interaction.user.username,
        rating: stars,
        comment,
        target_label: 'السيرفر',
        discord_message_id: msgId,
        created_at: Date.now(),
      });
      await interaction.reply({ content: `شكراً لتقييمك (${stars}/5)! تم تسجيل التقييم بنجاح.`, ephemeral: true });
      return;
    }

    // 16. /giveaway
    if (cmd === 'giveaway') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: 'تحتاج صلاحية إدارة السيرفر (Manage Server) لبدء سحب.', ephemeral: true });
        return;
      }
      const channel = interaction.channel;
      if (!channel || !channel.isTextBased()) {
        await interaction.reply({ content: 'استخدم هذا الأمر داخل قناة نصية.', ephemeral: true });
        return;
      }
      const prize = interaction.options.getString('prize', true).trim();
      const minutes = interaction.options.getInteger('minutes', true);
      const winnersCount = interaction.options.getInteger('winners') ?? 1;
      const endsAt = Date.now() + minutes * 60_000;
      const endTs = Math.floor(endsAt / 1000);

      const gw = createGiveawayRecord({
        guild_id: guildId,
        channel_id: channel.id,
        message_id: null,
        prize,
        description: `ينتهي السحب <t:${endTs}:R>`,
        winners_count: winnersCount,
        ends_at: endsAt,
        status: 'active',
        winner_ids_json: '[]',
        created_by: interaction.user.username,
        created_at: Date.now(),
      });

      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`sabrobot_giveaway_enter:${gw.id}`)
          .setLabel('اشترك في السحب')
          .setStyle(ButtonStyle.Primary),
      );
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(`سحب جديد: ${prize}`)
        .setDescription(
          `اضغط على الزر أدناه للدخول في السحب!\n\n• عدد الفائزين: **${winnersCount}**\n• ينتهي: <t:${endTs}:F> (<t:${endTs}:R>)\n• المنظّم: <@${interaction.user.id}>`,
        )
        .setFooter({ text: `Giveaway #${gw.id} · SABROBOT` })
        .setTimestamp(endsAt);

      const sent = await (channel as TextChannel).send({ embeds: [embed], components: [row] });
      db.prepare('UPDATE giveaways SET message_id = ? WHERE id = ?').run(sent.id, gw.id);

      addAuditLog({
        guild_id: guildId,
        category: 'giveaways',
        action: 'إنشاء سحب جديد',
        actor_id: interaction.user.id,
        actor_name: interaction.user.username,
        target_id: channel.id,
        target_name: `#${'name' in channel ? channel.name : channel.id}`,
        details: `${prize} (${minutes} دقيقة)`,
        source: 'bot',
      });

      await interaction.reply({ content: `تم نشر السحب #${gw.id} بنجاح!`, ephemeral: true });
      return;
    }

    // 17. /poll
    if (cmd === 'poll') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
        await interaction.reply({ content: 'تحتاج صلاحية إدارة الرسائل لإنشاء تصويت.', ephemeral: true });
        return;
      }
      const question = interaction.options.getString('question', true).trim();
      const options = [
        interaction.options.getString('option1', true).trim(),
        interaction.options.getString('option2', true).trim(),
        interaction.options.getString('option3')?.trim(),
        interaction.options.getString('option4')?.trim(),
      ].filter((v): v is string => Boolean(v));

      const emojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣'];
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(`تصويت: ${question}`)
        .setDescription(options.map((opt, idx) => `${emojis[idx]} ${opt}`).join('\n\n'))
        .setFooter({ text: `بواسطة ${interaction.user.username} · SABROBOT Polls` })
        .setTimestamp();

      await interaction.reply({ embeds: [embed] });
      const msg = await interaction.fetchReply();
      for (let i = 0; i < options.length; i++) {
        await msg.react(emojis[i]).catch(() => {});
      }
      return;
    }

    // 18. /clear
    if (cmd === 'clear') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
        await interaction.reply({ content: 'تحتاج صلاحية إدارة الرسائل (Manage Messages).', ephemeral: true });
        return;
      }
      const count = interaction.options.getInteger('count', true);
      const ch = interaction.channel;
      if (!ch || !ch.isTextBased() || !('bulkDelete' in ch)) {
        await interaction.reply({ content: 'لا يمكن حذف الرسائل في هذه القناة.', ephemeral: true });
        return;
      }
      const deleted = await ch.bulkDelete(count, true);
      addAuditLog({
        guild_id: guildId,
        category: 'moderation',
        action: 'مسح رسائل',
        actor_id: interaction.user.id,
        actor_name: interaction.user.username,
        target_id: ch.id,
        target_name: `#${'name' in ch && ch.name ? ch.name : ch.id}`,
        details: `تم حذف ${deleted.size} رسالة`,
        source: 'bot',
      });
      await interaction.reply({
        content: `تم حذف **${deleted.size}** رسالة بنجاح (الرسائل الأقدم من 14 يوماً لا يمكن حذفها جماعياً).`,
        ephemeral: true,
      });
      return;
    }

    // 19. /warn
    if (cmd === 'warn') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: 'تحتاج صلاحية الإشراف على الأعضاء (Moderate Members).', ephemeral: true });
        return;
      }
      const target = interaction.options.getUser('member', true);
      const reason = interaction.options.getString('reason', true).trim();
      if (target.bot) {
        await interaction.reply({ content: 'لا يمكن تحذير البوتات.', ephemeral: true });
        return;
      }
      createWarning({
        guild_id: guildId,
        user_id: target.id,
        username: target.username,
        moderator_id: interaction.user.id,
        moderator_name: interaction.user.username,
        reason,
        action_taken: 'warn',
      });
      const totalWarns = listWarnings(guildId).filter((w) => w.user_id === target.id).length;

      addAuditLog({
        guild_id: guildId,
        category: 'moderation',
        action: 'تحذير عضو',
        actor_id: interaction.user.id,
        actor_name: interaction.user.username,
        target_id: target.id,
        target_name: target.username,
        details: reason,
        source: 'bot',
      });
      await sendLogToChannel(
        guildId,
        logCfg.moderation_channel_id || settings.mod_log_channel_id,
        'تحذير عضو',
        `تم تحذير <@${target.id}> بواسطة <@${interaction.user.id}>.\nالسبب: ${reason}\nإجمالي التحذيرات: **${totalWarns}**`,
        '#B45309',
      );
      await target
        .send(`تم تسجيل تحذير لك في سيرفر **${guild.name}**.\nالسبب: ${reason}\nإجمالي تحذيراتك: ${totalWarns}`)
        .catch(() => {});

      await interaction.reply({
        content: `تم تحذير <@${target.id}> بنجاح (إجمالي التحذيرات: **${totalWarns}**).\nالسبب: ${reason}`,
      });
      return;
    }

    // 20. /warnings
    if (cmd === 'warnings') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: 'تحتاج صلاحية الإشراف على الأعضاء لعرض التحذيرات.', ephemeral: true });
        return;
      }
      const target = interaction.options.getUser('member', true);
      const userWarnings = listWarnings(guildId).filter((w) => w.user_id === target.id);
      if (userWarnings.length === 0) {
        await interaction.reply({ content: `لا توجد أي تحذيرات مسجلة على <@${target.id}>.`, ephemeral: true });
        return;
      }
      const lines = userWarnings.slice(0, 12).map((w, idx) => {
        const ts = Math.floor(w.created_at / 1000);
        return `**#${idx + 1}** · <t:${ts}:d> بواسطة **${w.moderator_name}**\nالسبب: ${w.reason}`;
      });
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(`سجل تحذيرات ${target.username} (${userWarnings.length})`)
        .setDescription(lines.join('\n\n').slice(0, 3900))
        .setTimestamp();
      await interaction.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    // 21. /timeout
    if (cmd === 'timeout') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: 'تحتاج صلاحية إسكات الأعضاء (Moderate Members).', ephemeral: true });
        return;
      }
      const targetUser = interaction.options.getUser('member', true);
      const minutes = interaction.options.getInteger('minutes', true);
      const reason = interaction.options.getString('reason')?.trim() || `بواسطة ${interaction.user.username}`;
      const member = await guild.members.fetch(targetUser.id).catch(() => null);
      if (!member) {
        await interaction.reply({ content: 'لم يتم العثور على هذا العضو داخل السيرفر.', ephemeral: true });
        return;
      }
      if (!member.moderatable || member.id === guild.ownerId) {
        await interaction.reply({ content: 'لا يملك البوت صلاحية كافية لإسكات هذا العضو (تحقق من ترتيب الرتب).', ephemeral: true });
        return;
      }
      await member.timeout(minutes * 60_000, reason);
      addAuditLog({
        guild_id: guildId,
        category: 'moderation',
        action: 'إسكات مؤقت (Timeout)',
        actor_id: interaction.user.id,
        actor_name: interaction.user.username,
        target_id: targetUser.id,
        target_name: targetUser.username,
        details: `${minutes} دقيقة — ${reason}`,
        source: 'bot',
      });
      await sendLogToChannel(
        guildId,
        logCfg.moderation_channel_id || settings.mod_log_channel_id,
        'إسكات مؤقت (Timeout)',
        `تم إسكات <@${targetUser.id}> لمدة **${minutes} دقيقة** بواسطة <@${interaction.user.id}>.\nالسبب: ${reason}`,
        '#B45309',
      );
      await interaction.reply({ content: `تم إسكات <@${targetUser.id}> لمدة **${minutes}** دقيقة. السبب: ${reason}` });
      return;
    }

    // 22. /untimeout
    if (cmd === 'untimeout') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: 'تحتاج صلاحية Moderate Members.', ephemeral: true });
        return;
      }
      const targetUser = interaction.options.getUser('member', true);
      const member = await guild.members.fetch(targetUser.id).catch(() => null);
      if (!member || !member.moderatable) {
        await interaction.reply({ content: 'تعذر تعديل حالة هذا العضو (تحقق من وجوده وترتيب الرتب).', ephemeral: true });
        return;
      }
      await member.timeout(null, `فك الإسكات بواسطة ${interaction.user.username}`);
      addAuditLog({
        guild_id: guildId,
        category: 'moderation',
        action: 'فك الإسكات المؤقت',
        actor_id: interaction.user.id,
        actor_name: interaction.user.username,
        target_id: targetUser.id,
        target_name: targetUser.username,
        details: 'إزالة Timeout',
        source: 'bot',
      });
      await interaction.reply({ content: `تم فك الإسكات المؤقت عن <@${targetUser.id}> بنجاح.` });
      return;
    }

    // 23. /kick
    if (cmd === 'kick') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.KickMembers)) {
        await interaction.reply({ content: 'تحتاج صلاحية طرد الأعضاء (Kick Members).', ephemeral: true });
        return;
      }
      const targetUser = interaction.options.getUser('member', true);
      const reason = interaction.options.getString('reason')?.trim() || `بواسطة ${interaction.user.username}`;
      const member: GuildMember | null = await guild.members.fetch(targetUser.id).catch(() => null);
      if (!member) {
        await interaction.reply({ content: 'العضو غير موجود في السيرفر.', ephemeral: true });
        return;
      }
      if (!member.kickable) {
        await interaction.reply({ content: 'لا يمكن طرد هذا العضو (رتبته أعلى من البوت أو هو مالك السيرفر).', ephemeral: true });
        return;
      }
      await member.kick(reason);
      addAuditLog({
        guild_id: guildId,
        category: 'moderation',
        action: 'طرد عضو',
        actor_id: interaction.user.id,
        actor_name: interaction.user.username,
        target_id: targetUser.id,
        target_name: targetUser.username,
        details: reason,
        source: 'bot',
      });
      await sendLogToChannel(
        guildId,
        logCfg.moderation_channel_id || settings.mod_log_channel_id,
        'طرد عضو',
        `تم طرد **${targetUser.username}** (<@${targetUser.id}>) بواسطة <@${interaction.user.id}>.\nالسبب: ${reason}`,
        '#9F1239',
      );
      await interaction.reply({ content: `تم طرد <@${targetUser.id}> من السيرفر. السبب: ${reason}` });
      return;
    }

    // 24. /ban
    if (cmd === 'ban') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers)) {
        await interaction.reply({ content: 'تحتاج صلاحية حظر الأعضاء (Ban Members).', ephemeral: true });
        return;
      }
      const targetUser = interaction.options.getUser('member', true);
      const reason = interaction.options.getString('reason')?.trim() || `بواسطة ${interaction.user.username}`;
      const member = await guild.members.fetch(targetUser.id).catch(() => null);
      if (member && !member.bannable) {
        await interaction.reply({ content: 'لا يمكن حظر هذا العضو (رتبته أعلى من البوت أو هو مالك السيرفر).', ephemeral: true });
        return;
      }
      await guild.members.ban(targetUser.id, { reason });
      addAuditLog({
        guild_id: guildId,
        category: 'moderation',
        action: 'حظر عضو (/ban)',
        actor_id: interaction.user.id,
        actor_name: interaction.user.username,
        target_id: targetUser.id,
        target_name: targetUser.username,
        details: reason,
        source: 'bot',
      });
      await sendLogToChannel(
        guildId,
        logCfg.moderation_channel_id || settings.mod_log_channel_id,
        'حظر عضو',
        `تم حظر **${targetUser.username}** (<@${targetUser.id}>) بواسطة <@${interaction.user.id}>.\nالسبب: ${reason}`,
        '#9F1239',
      );
      await interaction.reply({ content: `تم حظر <@${targetUser.id}> من السيرفر بنجاح. السبب: ${reason}` });
      return;
    }

    // 25. /lock & 26. /unlock
    if (cmd === 'lock' || cmd === 'unlock') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({ content: 'تحتاج صلاحية إدارة القنوات (Manage Channels).', ephemeral: true });
        return;
      }
      const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
      if (!targetChannel || !('permissionOverwrites' in targetChannel)) {
        await interaction.reply({ content: 'يرجى اختيار قناة نصية صالحة.', ephemeral: true });
        return;
      }
      const lockState = cmd === 'lock';
      await (targetChannel as TextChannel).permissionOverwrites.edit(
        guild.roles.everyone,
        { SendMessages: lockState ? false : null },
        { reason: `${lockState ? 'قفل' : 'فتح'} القناة بواسطة ${interaction.user.username}` },
      );
      addAuditLog({
        guild_id: guildId,
        category: 'moderation',
        action: lockState ? 'قفل قناة' : 'فتح قناة',
        actor_id: interaction.user.id,
        actor_name: interaction.user.username,
        target_id: targetChannel.id,
        target_name: `#${(targetChannel as TextChannel).name || targetChannel.id}`,
        details: lockState ? 'منع إرسال الرسائل لـ @everyone' : 'السماح بإرسال الرسائل',
        source: 'bot',
      });
      await interaction.reply({
        content: lockState
          ? `تم قفل القناة <#${targetChannel.id}> بنجاح.`
          : `تم إعادة فتح القناة <#${targetChannel.id}> بنجاح.`,
      });
      return;
    }

    // 27. /slowmode
    if (cmd === 'slowmode') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({ content: 'تحتاج صلاحية إدارة القنوات (Manage Channels).', ephemeral: true });
        return;
      }
      const seconds = interaction.options.getInteger('seconds', true);
      const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
      if (!targetChannel || !('setRateLimitPerUser' in targetChannel)) {
        await interaction.reply({ content: 'لا يمكن ضبط الوضع البطيء في هذه القناة.', ephemeral: true });
        return;
      }
      await (targetChannel as TextChannel).setRateLimitPerUser(
        seconds,
        `ضبط الوضع البطيء بواسطة ${interaction.user.username}`,
      );
      await interaction.reply({
        content:
          seconds === 0
            ? `تم إيقاف الوضع البطيء في القناة <#${targetChannel.id}>.`
            : `تم ضبط الوضع البطيء في <#${targetChannel.id}> على **${seconds} ثانية** بين كل رسالة.`,
      });
      return;
    }

    // 28. /embed
    if (cmd === 'embed') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
        await interaction.reply({ content: 'تحتاج صلاحية إدارة الرسائل (Manage Messages).', ephemeral: true });
        return;
      }
      const title = interaction.options.getString('title', true).trim();
      const description = interaction.options.getString('description', true).trim();
      const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
      const colorInput = interaction.options.getString('color')?.trim();
      const colorInt =
        colorInput && /^#[0-9A-Fa-f]{6}$/.test(colorInput)
          ? hexToDiscordColorInt(colorInput)
          : embedColor;

      if (!targetChannel || !('send' in targetChannel)) {
        await interaction.reply({ content: 'تعذر الإرسال إلى القناة المحددة.', ephemeral: true });
        return;
      }
      const customEmbed = new EmbedBuilder()
        .setColor(colorInt)
        .setTitle(title)
        .setDescription(description)
        .setFooter({ text: guild.name, iconURL: guild.iconURL() || undefined })
        .setTimestamp();

      await (targetChannel as TextChannel).send({ embeds: [customEmbed] });
      await interaction.reply({ content: `تم إرسال الـ Embed بنجاح في <#${targetChannel.id}>.`, ephemeral: true });
      return;
    }

    // 29. /say
    if (cmd === 'say') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
        await interaction.reply({ content: 'تحتاج صلاحية إدارة الرسائل (Manage Messages).', ephemeral: true });
        return;
      }
      const msgText = interaction.options.getString('message', true).trim();
      const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
      if (!targetChannel || !('send' in targetChannel)) {
        await interaction.reply({ content: 'تعذر الإرسال إلى القناة المحددة.', ephemeral: true });
        return;
      }
      await (targetChannel as TextChannel).send({ content: msgText });
      await interaction.reply({ content: `تم إرسال الرسالة في <#${targetChannel.id}>.`, ephemeral: true });
      return;
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'حدث خطأ أثناء تنفيذ الأمر';
    recordCommandExecution(cmd, false, 0, errMsg, guildId);
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({ content: `تعذر تنفيذ الأمر: ${errMsg}`, ephemeral: true }).catch(() => {});
    } else {
      await interaction.reply({ content: `تعذر تنفيذ الأمر: ${errMsg}`, ephemeral: true }).catch(() => {});
    }
  }
}
