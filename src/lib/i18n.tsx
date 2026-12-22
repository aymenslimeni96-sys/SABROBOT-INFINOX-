import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { apiFetch } from './api.ts';
import type { DashboardLang } from '../types.ts';

const STORAGE_KEY = 'sabrobot_dashboard_lang';

export const LANG_META: Record<
  DashboardLang,
  { label: string; short: string; dir: 'rtl' | 'ltr'; locale: string; flag: string }
> = {
  ar: { label: 'العربية', short: 'عربي', dir: 'rtl', locale: 'ar-SA', flag: '🇸🇦' },
  fr: { label: 'Français', short: 'FR', dir: 'ltr', locale: 'fr-FR', flag: '🇫🇷' },
  zh: { label: '简体中文 (Chinese)', short: '简体中文', dir: 'ltr', locale: 'zh-CN', flag: '🇨🇳' },
  'pt-BR': { label: 'Português (Brasil)', short: 'BR', dir: 'ltr', locale: 'pt-BR', flag: '🇧🇷' },
  vi: { label: 'Tiếng Việt', short: 'VI', dir: 'ltr', locale: 'vi-VN', flag: '🇻🇳' },
  en: { label: 'English', short: 'EN', dir: 'ltr', locale: 'en-US', flag: '🌐' },
};

const TRANSLATIONS: Record<DashboardLang, Record<string, string>> = {
  ar: {
    brandTitle: '『 قِيَادَة ديسكورد 』',
    brandSubtitle: 'منصة القيادة والتحكم الذكية لإدارة سيرفرات Discord باحترافية وأمان.',
    founderName: '𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
    founderTag: 'BY CREATOR',
    founderBio: 'المطوّر والمؤسس الرسمي للمنصة.',
    founderRoleNote: 'المشرف الأعلى والهندسة الملكية لمنظومة SABROBOT',
    communityTitle: '『 مجتمع SABROBOT الرسمي 』',
    communityDesc: 'انضم إلى مجتمعنا الرسمي للحصول على الدعم والمساعدة وآخر التحديثات.',
    communityBtn: 'الانضمام إلى سيرفر البوت',
    communityHint: 'سيرفر المجتمع والدعم الرسمي',
    marketingPillar1: 'قوة التحكم، هيبة الإدارة.',
    marketingPillar1Desc: 'أدوات متكاملة لقيادة السيرفرات، ضبط الرتب والصلاحيات، وإدارة المجتمع بثقة كاملة.',
    marketingPillar2: 'حماية متقدمة لسيرفرك.',
    marketingPillar2Desc: 'رصد فوري لمحاولات التخريب وحذف القنوات أو الرتب، مع قفل طارئ يحمي كيان السيرفر.',
    marketingPillar3: 'إدارة ذكية من مكان واحد.',
    marketingPillar3Desc: 'التذاكر بالمعاينة المباشرة، الترحيب المصوّر، النسخ الاحتياطي، والسجلات في واجهة موحّدة.',
    marketingPillar4: 'أمان، سرعة، واحترافية.',
    marketingPillar4Desc: 'ربط رسمي وآمن عبر Discord وتنفيذ فوري مع الحفاظ التام على خصوصية المفاتيح.',
    navGroupCommand: 'القيادة والذكاء الاصطناعي',
    navGroupStore: 'المتجر والاقتصاد',
    navGroupCommunity: 'المجتمع والتفاعل',
    navGroupAutomation: 'الأتمتة والرسائل',
    navGroupSecurity: 'الإدارة والأمان',
    navOverview: 'لوحة المعلومات',
    navAiControlCenter: 'مركز التحكم والمراقبة (AI Control Center)',
    navAiServerManager: 'إدارة السيرفر بالذكاء (AI Server Manager)',
    navAiBuilder: 'إنشاء السيرفر بالذكاء',
    navAiAssistant: 'المساعد الذكي',
    navAnalytics: 'الإحصائيات والمراقبة',
    navStore: 'المتجر المتكامل',
    navLevels: 'المستويات والخبرة XP',
    navEconomy: 'الاقتصاد والعملات',
    navGiveaways: 'السحوبات والهدايا',
    navSuggestions: 'الاقتراحات والتصويت',
    navApplications: 'التقديمات والنماذج',
    navReviews: 'التقييمات',
    navEvents: 'المناسبات والتذكيرات',
    navWelcome: 'الترحيب والمغادرة',
    navTickets: 'نظام التذاكر',
    navAutoReplies: 'الردود التلقائية',
    navCustomCommands: 'الأوامر المخصصة',
    navAnnouncements: 'الإعلانات والجدولة',
    navProtection: 'مكافحة الهكرز والتخريب',
    navModeration: 'الأعضاء والتحذيرات',
    navChannels: 'إدارة القنوات',
    navRoles: 'الرتب والصلاحيات',
    navLogs: 'السجلات الكاملة',
    navBackups: 'النسخ الاحتياطي والاستعادة',
    navOwnerSecret: 'OWNER SECRET ZONE',
    switchServer: 'تغيير السيرفر',
    servers: 'السيرفرات',
    serverDashboard: 'لوحة إدارة السيرفر',
    logout: 'تسجيل الخروج',
    exitShort: 'خروج',
    saveChanges: 'حفظ التغييرات',
    close: 'إغلاق',
    cancel: 'إلغاء',
    refresh: 'تحديث',
    delete: 'حذف',
    preview: 'معاينة',
    openDashboard: 'فتح لوحة التحكم',
    inviteBot: 'إضافة البوت',
    botConnected: 'البوت متصل',
    botNotAdded: 'البوت غير مضاف',
    ownerRole: 'مالك السيرفر',
    managerRole: 'إدارة السيرفر',
    selectServerTitle: 'اختر سيرفر Discord للإدارة',
    selectServerDesc: 'تظهر هنا جميع السيرفرات التي تملك فيها صلاحية المالك أو إدارة السيرفر (Manage Server) مع حالة اتصال البوت.',
    refreshServers: 'تحديث السيرفرات',
    searchServersPlaceholder: 'ابحث باسم السيرفر أو المعرف...',
    filterAll: 'الكل',
    filterConnected: 'متصل بالبوت',
    filterNeedsBot: 'يحتاج دعوة البوت',
    noManageableServers: 'لا توجد سيرفرات متاحة لإدارتها حالياً',
    noManageableServersDesc: 'تأكد من أنك تملك صلاحية Administrator أو Manage Server في سيرفر Discord واحد على الأقل.',
    loginCta: 'تسجيل الدخول إلى لوحة التحكم',
    loginShort: 'تسجيل الدخول',
    loginConnecting: 'جاري فتح نافذة Discord...',
    loginTitle: '『 قِيَادَة ديسكورد 』',
    loginSubtitle: 'منصة القيادة والتحكم الذكية لإدارة سيرفرات Discord باحترافية وأمان.',
    loginBadge: 'SABROBOT ROYAL COMMAND · مصادقة رسمية عبر Discord',
    loginInviteBtn: 'دعوة البوت إلى سيرفرك',
    loginTrust1: 'اتصال مشفر مع Discord',
    loginTrust2: 'نسخ احتياطي واستعادة آمنة',
    loginTrust3: 'متوافق تماماً مع Android وHuawei',
    loginNavPillars: 'مرتكزات القوة',
    loginNavCommunity: 'مجتمع البوت',
    loginNavSystems: 'الأنظمة الملكية',
    loginNavSecurity: 'الحماية والنسخ',
    loginNavSetup: 'ربط Discord',
    capabilitiesHeading: 'منظومة أنظمة متكاملة لإدارة السيرفر باحترافية',
    capabilitiesSubheading: 'كل نظام مصمم للعمل المباشر مع Discord API وبمعاينة واضحة قبل التنفيذ.',
    serversReadyTitle: 'إدارة السيرفرات وحالة الاتصال',
    serversReadyDesc: 'عرض جميع السيرفرات التي تديرها مع حالة اتصال البوت في كل سيرفر وزر دخول مباشر إلى لوحة الإدارة.',
    overviewTitle: 'لوحة القيادة العامة',
    overviewSubtitle: 'ملخص فوري لحالة السيرفر واتصال البوت والأنظمة النشطة.',
    openTickets: 'التذاكر المفتوحة',
    activeModules: 'الأنظمة المفعلة',
    announcementsSent: 'الإعلانات المرسلة',
    auditRecords: 'سجلات التدقيق',
    recentEvents: 'آخر الأحداث في السيرفر',
    quickShortcuts: 'الوصول السريع للأنظمة',
    members: 'الأعضاء',
    onlineNow: 'متصلون الآن',
    channelsCount: 'القنوات',
    rolesCount: 'الرتب',
    ticketTitle: 'نظام التذاكر الفاخر والمعاينة المباشرة',
    ticketDesc: 'صمّم لوحة التذاكر، عدّل العنوان والوصف والألوان والصورة والأزرار، وعاين شكل اللوحة والتذكرة المفتوحة قبل التفعيل.',
    protectionTitle: 'درع مكافحة الهكرز والتخريب (Anti-Hackers & Anti-Nuke)',
    protectionDesc: 'حماية القنوات والرتب من التخريب مع استعادة فورية للقنوات المحذوفة وعزل المخربين وقفل طارئ للسيرفر.',
    backupTitle: 'مركز النسخ الاحتياطي والاستعادة (SERVER BACKUP & RESTORE)',
    backupDesc: 'نسخ القنوات والتصنيفات والرتب والصلاحيات وإعدادات السيرفر تلقائياً ويدوياً، مع معاينة التغييرات والاستعادة الآمنة دون تكرار.',
    footerRights: '『 قِيَادَة ديسكورد 』 · منظومة SABROBOT الملكية · المطوّر 𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
  },
  fr: {
    brandTitle: '『 Commandement Discord 』',
    brandSubtitle: 'Plateforme intelligente de commande et de contrôle pour gérer vos serveurs Discord avec sécurité et prestige.',
    founderName: '𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
    founderTag: 'BY CREATOR',
    founderBio: 'Développeur officiel et fondateur de la plateforme.',
    founderRoleNote: 'Architecte principal et fondateur de l’écosystème SABROBOT',
    communityTitle: '『 Communauté Officielle SABROBOT 』',
    communityDesc: 'Rejoignez notre serveur officiel pour obtenir de l’aide, du support et les dernières mises à jour.',
    communityBtn: 'Rejoindre le serveur du bot',
    communityHint: 'Communauté et support officiel',
    marketingPillar1: 'Puissance de contrôle, prestige de gestion.',
    marketingPillar1Desc: 'Outils complets pour diriger vos serveurs, configurer les rôles et administrer la communauté.',
    marketingPillar2: 'Protection avancée pour votre serveur.',
    marketingPillar2Desc: 'Détection instantanée des suppressions abusives et verrouillage d’urgence en un clic.',
    marketingPillar3: 'Gestion intelligente centralisée.',
    marketingPillar3Desc: 'Tickets avec aperçu en direct, cartes de bienvenue, sauvegardes et journaux réunis.',
    marketingPillar4: 'Sécurité, rapidité et professionnalisme.',
    marketingPillar4Desc: 'Connexion officielle Discord et exécution immédiate tout en gardant vos clés protégées.',
    navGroupCommand: 'Commandement & IA',
    navGroupStore: 'Boutique & Économie',
    navGroupCommunity: 'Communauté & Interaction',
    navGroupAutomation: 'Automatisation & Messages',
    navGroupSecurity: 'Administration & Sécurité',
    navOverview: 'Vue d’ensemble',
    navAiControlCenter: 'Centre de Contrôle & Diagnostic IA',
    navAiServerManager: 'Gestionnaire de Serveur IA',
    navAiBuilder: 'Créateur IA de serveur',
    navAiAssistant: 'Assistant IA',
    navAnalytics: 'Analytiques',
    navStore: 'Boutique du serveur',
    navLevels: 'Niveaux & XP',
    navEconomy: 'Économie',
    navGiveaways: 'Concours & Cadeaux',
    navSuggestions: 'Suggestions',
    navApplications: 'Candidatures',
    navReviews: 'Avis',
    navEvents: 'Événements & Rappels',
    navWelcome: 'Bienvenue & Départ',
    navTickets: 'Système de tickets',
    navAutoReplies: 'Réponses auto',
    navCustomCommands: 'Commandes perso',
    navAnnouncements: 'Annonces',
    navProtection: 'Protection & Anti-Nuke',
    navModeration: 'Membres & Modération',
    navChannels: 'Salons',
    navRoles: 'Rôles & Permissions',
    navLogs: 'Journaux complets',
    navBackups: 'Sauvegarde & Restauration',
    navOwnerSecret: 'OWNER SECRET ZONE',
    switchServer: 'Changer de serveur',
    servers: 'Serveurs',
    serverDashboard: 'Panneau du serveur',
    logout: 'Déconnexion',
    exitShort: 'Quitter',
    saveChanges: 'Enregistrer',
    close: 'Fermer',
    cancel: 'Annuler',
    refresh: 'Actualiser',
    delete: 'Supprimer',
    preview: 'Aperçu',
    openDashboard: 'Ouvrir le panneau',
    inviteBot: 'Ajouter le bot',
    botConnected: 'Bot connecté',
    botNotAdded: 'Bot non ajouté',
    ownerRole: 'Propriétaire',
    managerRole: 'Administrateur',
    selectServerTitle: 'Choisissez un serveur Discord à gérer',
    selectServerDesc: 'Les serveurs où vous disposez de la permission Gérer le serveur s’affichent ci-dessous.',
    refreshServers: 'Actualiser les serveurs',
    searchServersPlaceholder: 'Rechercher par nom ou ID...',
    filterAll: 'Tous',
    filterConnected: 'Bot connecté',
    filterNeedsBot: 'À configurer',
    noManageableServers: 'Aucun serveur gérable trouvé',
    noManageableServersDesc: 'Assurez-vous d’avoir la permission Administrateur ou Gérer le serveur sur Discord.',
    loginCta: 'Se connecter au tableau de bord',
    loginShort: 'Connexion',
    loginConnecting: 'Ouverture de Discord...',
    loginTitle: '『 Commandement Discord 』',
    loginSubtitle: 'Plateforme intelligente de commande et de contrôle pour gérer vos serveurs Discord avec sécurité et prestige.',
    loginBadge: 'SABROBOT ROYAL COMMAND · Authentification Discord',
    loginInviteBtn: 'Inviter le bot',
    loginTrust1: 'Connexion chiffrée Discord',
    loginTrust2: 'Sauvegarde & restauration sûres',
    loginTrust3: 'Compatible Android & mobile',
    loginNavPillars: 'Atouts',
    loginNavCommunity: 'Communauté',
    loginNavSystems: 'Systèmes',
    loginNavSecurity: 'Sécurité',
    loginNavSetup: 'Connexion Discord',
    capabilitiesHeading: 'Des systèmes intégrés pour une gestion complète du serveur',
    capabilitiesSubheading: 'Chaque module se connecte directement à l’API Discord avec aperçu en direct.',
    serversReadyTitle: 'Répertoire des serveurs & statut',
    serversReadyDesc: 'Affichez tous vos serveurs avec l’état du bot en temps réel et l’accès direct au panneau.',
    overviewTitle: 'Tableau de bord général',
    overviewSubtitle: 'Résumé instantané de votre serveur, du bot et des modules actifs.',
    openTickets: 'Tickets ouverts',
    activeModules: 'Modules actifs',
    announcementsSent: 'Annonces envoyées',
    auditRecords: 'Journaux d’audit',
    recentEvents: 'Activité récente du serveur',
    quickShortcuts: 'Accès rapide',
    members: 'Membres',
    onlineNow: 'En ligne',
    channelsCount: 'Salons',
    rolesCount: 'Rôles',
    ticketTitle: 'Système de tickets avec aperçu en direct',
    ticketDesc: 'Personnalisez titre, description, couleurs, image et boutons avant publication.',
    protectionTitle: 'Bouclier Anti-Nuke & Sécurité',
    protectionDesc: 'Détecte les suppressions anormales avec verrouillage d’urgence instantané.',
    backupTitle: 'Centre de Sauvegarde & Restauration',
    backupDesc: 'Sauvegardez salons, catégories, rôles et permissions avec restauration sans doublons.',
    footerRights: '『 Commandement Discord 』 · SABROBOT · Par 𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
  },
  zh: {
    brandTitle: '『 Discord 指挥中心 』',
    brandSubtitle: '专业、安全、智能的 Discord 服务器指挥与管理控制平台。',
    founderName: '𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
    founderTag: 'BY CREATOR',
    founderBio: '平台官方开发者与创始人。',
    founderRoleNote: 'SABROBOT 皇家系统首席架构师与创始人',
    communityTitle: '『 SABROBOT 官方社区 』',
    communityDesc: '加入我们的官方社区服务器，获取技术支持、使用帮助与最新功能更新。',
    communityBtn: '加入机器人官方服务器',
    communityHint: '官方技术支持与更新社区',
    marketingPillar1: '掌控之力，管理之威。',
    marketingPillar1Desc: '全方位指挥工具，从容统筹社区秩序、身份组架构与管理权限体系。',
    marketingPillar2: '为您的服务器提供高阶安全护盾。',
    marketingPillar2Desc: '实时侦测异常删频道、删身份组或高危权限变更，支持一键紧急锁定止损。',
    marketingPillar3: '一处集成，智慧统筹管理。',
    marketingPillar3Desc: '实时预览工单系统、定制欢迎图像、自动定时备份与完整审计日志一站掌握。',
    marketingPillar4: '安全、极速、专业可靠。',
    marketingPillar4Desc: '通过 Discord 官方安全授权登录，极速联动 API，敏感密钥绝不泄露至前端。',
    navGroupCommand: '核心控制与智能助手',
    navGroupStore: '商店与经济系统',
    navGroupCommunity: '社区互动中心',
    navGroupAutomation: '自动化与消息系统',
    navGroupSecurity: '安全防护与备份中心',
    navOverview: '控制总览',
    navAiControlCenter: 'AI 控制中心与深度诊断',
    navAiServerManager: 'AI 服务器自然语言管家',
    navAiBuilder: 'AI 智能建服',
    navAiAssistant: '智能助手',
    navAnalytics: '数据分析监控',
    navStore: '服务器商店',
    navLevels: '等级与经验 XP',
    navEconomy: '经济与货币',
    navGiveaways: '抽奖活动',
    navSuggestions: '建议与投票',
    navApplications: '表单与申请',
    navReviews: '评价中心',
    navEvents: '活动与提醒',
    navWelcome: '欢迎与离开',
    navTickets: '工单系统',
    navAutoReplies: '自动回复',
    navCustomCommands: '自定义指令',
    navAnnouncements: '公告与定时发布',
    navProtection: '反破坏安全护盾',
    navModeration: '成员与警告管理',
    navChannels: '频道管理',
    navRoles: '身份组与权限',
    navLogs: '完整审计日志',
    navBackups: '服务器备份与恢复',
    navOwnerSecret: 'OWNER SECRET ZONE',
    switchServer: '切换服务器',
    servers: '服务器列表',
    serverDashboard: '服务器管理面板',
    logout: '退出登录',
    exitShort: '退出',
    saveChanges: '保存更改',
    close: '关闭',
    cancel: '取消',
    refresh: '刷新',
    delete: '删除',
    preview: '预览',
    openDashboard: '打开控制台',
    inviteBot: '添加机器人',
    botConnected: '机器人已连接',
    botNotAdded: '未添加机器人',
    ownerRole: '服务器所有者',
    managerRole: '管理员',
    selectServerTitle: '选择要管理的 Discord 服务器',
    selectServerDesc: '此处显示您拥有所有者或管理权限的所有服务器，并实时展示机器人连接状态。',
    refreshServers: '刷新服务器列表',
    searchServersPlaceholder: '搜索服务器名称或 ID...',
    filterAll: '全部',
    filterConnected: '已连接机器人',
    filterNeedsBot: '待添加机器人',
    noManageableServers: '暂无可管理的服务器',
    noManageableServersDesc: '请确保您至少在一个 Discord 服务器中拥有管理员或管理服务器权限。',
    loginCta: '登录控制面板',
    loginShort: '登录',
    loginConnecting: '正在打开 Discord 授权窗口...',
    loginTitle: '『 Discord 指挥中心 』',
    loginSubtitle: '专业、安全、智能的 Discord 服务器指挥与管理控制平台。',
    loginBadge: 'SABROBOT ROYAL COMMAND · Discord 官方安全认证',
    loginInviteBtn: '邀请机器人加入服务器',
    loginTrust1: 'Discord 加密授权',
    loginTrust2: '安全备份与恢复',
    loginTrust3: '深度适配 Android 与 Huawei',
    loginNavPillars: '核心优势',
    loginNavCommunity: '官方社区',
    loginNavSystems: '核心系统',
    loginNavSecurity: '安全与备份',
    loginNavSetup: 'Discord 联动',
    capabilitiesHeading: '专业级 Discord 服务器管理模块矩阵',
    capabilitiesSubheading: '所有功能直连 Discord API，支持部署前实时预览。',
    serversReadyTitle: '服务器管理目录与在线状态',
    serversReadyDesc: '列出您可管理的全部服务器，清晰呈现机器人连接状态并支持一键进入管理面板。',
    overviewTitle: '服务器指挥总览',
    overviewSubtitle: '实时掌握服务器结构、机器人连接状态与已启用模块。',
    openTickets: '开启中的工单',
    activeModules: '已启用模块',
    announcementsSent: '已发送公告',
    auditRecords: '审计记录',
    recentEvents: '近期服务器动态',
    quickShortcuts: '快捷模块入口',
    members: '成员数',
    onlineNow: '当前在线',
    channelsCount: '频道数',
    rolesCount: '身份组',
    ticketTitle: '豪华工单系统与实时预览',
    ticketDesc: '自定义工单面板标题、简介、颜色、横幅图片与多部门按钮，启用前实时预览工单外观。',
    protectionTitle: '反破坏安全护盾 (Anti-Nuke)',
    protectionDesc: '侦测异常删频道、删身份组与高危权限变动，支持一键紧急锁定全面保护服务器。',
    backupTitle: '服务器备份与安全恢复中心 (SERVER BACKUP & RESTORE)',
    backupDesc: '自动与手动备份频道、分组、身份组、权限覆盖及服务器设置，恢复前支持差异预览且防重复创建。',
    footerRights: '『 Discord 指挥中心 』 · SABROBOT 皇家套件 · 开发者 𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
  },
  'pt-BR': {
    brandTitle: '『 Comando Discord 』',
    brandSubtitle: 'Plataforma inteligente de comando e controle para gerenciar servidores Discord com segurança e autoridade.',
    founderName: '𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
    founderTag: 'BY CREATOR',
    founderBio: 'Desenvolvedor oficial e fundador da plataforma.',
    founderRoleNote: 'Arquiteto principal e fundador do sistema SABROBOT',
    communityTitle: '『 Comunidade Oficial SABROBOT 』',
    communityDesc: 'Entre no nosso servidor oficial para suporte, ajuda e atualizações recentes.',
    communityBtn: 'Entrar no servidor do bot',
    communityHint: 'Comunidade e suporte oficial',
    marketingPillar1: 'Poder de controle, prestígio na gestão.',
    marketingPillar1Desc: 'Ferramentas completas para liderar servidores, organizar cargos e moderar com confiança.',
    marketingPillar2: 'Proteção avançada para o seu servidor.',
    marketingPillar2Desc: 'Detecção imediata de exclusões suspeitas com bloqueio de emergência em um toque.',
    marketingPillar3: 'Gestão inteligente em um só lugar.',
    marketingPillar3Desc: 'Tickets com prévia ao vivo, cartões de boas-vindas, backups e registros completos.',
    marketingPillar4: 'Segurança, velocidade e profissionalismo.',
    marketingPillar4Desc: 'Integração oficial com o Discord mantendo todas as chaves protegidas no servidor.',
    navGroupCommand: 'Comando & IA',
    navGroupStore: 'Loja & Economia',
    navGroupCommunity: 'Comunidade & Engajamento',
    navGroupAutomation: 'Automação & Mensagens',
    navGroupSecurity: 'Administração & Segurança',
    navOverview: 'Visão Geral',
    navAiControlCenter: 'Centro de Controle & Diagnóstico IA',
    navAiServerManager: 'Gerenciador de Servidor IA',
    navAiBuilder: 'Criador de Servidor IA',
    navAiAssistant: 'Assistente IA',
    navAnalytics: 'Análises',
    navStore: 'Loja do Servidor',
    navLevels: 'Níveis & XP',
    navEconomy: 'Economia',
    navGiveaways: 'Sorteios',
    navSuggestions: 'Sugestões',
    navApplications: 'Formulários',
    navReviews: 'Avaliações',
    navEvents: 'Eventos & Lembretes',
    navWelcome: 'Boas-vindas & Saída',
    navTickets: 'Sistema de Tickets',
    navAutoReplies: 'Respostas Automáticas',
    navCustomCommands: 'Comandos Personalizados',
    navAnnouncements: 'Anúncios',
    navProtection: 'Proteção & Anti-Nuke',
    navModeration: 'Membros & Moderação',
    navChannels: 'Canais',
    navRoles: 'Cargos & Permissões',
    navLogs: 'Registros Completos',
    navBackups: 'Backup & Restauração',
    navOwnerSecret: 'OWNER SECRET ZONE',
    switchServer: 'Trocar Servidor',
    servers: 'Servidores',
    serverDashboard: 'Painel do Servidor',
    logout: 'Sair',
    exitShort: 'Sair',
    saveChanges: 'Salvar Alterações',
    close: 'Fechar',
    cancel: 'Cancelar',
    refresh: 'Atualizar',
    delete: 'Excluir',
    preview: 'Pré-visualizar',
    openDashboard: 'Abrir Painel',
    inviteBot: 'Adicionar Bot',
    botConnected: 'Bot Conectado',
    botNotAdded: 'Bot Não Adicionado',
    ownerRole: 'Dono do Servidor',
    managerRole: 'Administrador',
    selectServerTitle: 'Selecione um servidor Discord para gerenciar',
    selectServerDesc: 'Os servidores onde você tem permissão de Dono ou Gerenciar Servidor aparecem abaixo.',
    refreshServers: 'Atualizar Servidores',
    searchServersPlaceholder: 'Buscar por nome ou ID...',
    filterAll: 'Todos',
    filterConnected: 'Bot Conectado',
    filterNeedsBot: 'Precisa Adicionar',
    noManageableServers: 'Nenhum servidor disponível',
    noManageableServersDesc: 'Verifique se você possui permissão de Administrador ou Gerenciar Servidor no Discord.',
    loginCta: 'Entrar no painel de controle',
    loginShort: 'Entrar',
    loginConnecting: 'Abrindo janela do Discord...',
    loginTitle: '『 Comando Discord 』',
    loginSubtitle: 'Plataforma inteligente de comando e controle para gerenciar servidores Discord com segurança e autoridade.',
    loginBadge: 'SABROBOT ROYAL COMMAND · Autenticação Discord',
    loginInviteBtn: 'Convidar Bot para o Servidor',
    loginTrust1: 'Conexão segura com Discord',
    loginTrust2: 'Backup e restauração seguros',
    loginTrust3: 'Compatível com Android e celular',
    loginNavPillars: 'Pilares',
    loginNavCommunity: 'Comunidade',
    loginNavSystems: 'Sistemas',
    loginNavSecurity: 'Segurança',
    loginNavSetup: 'Conexão Discord',
    capabilitiesHeading: 'Sistemas integrados para controle completo do servidor',
    capabilitiesSubheading: 'Cada módulo conecta-se diretamente à API do Discord com prévia em tempo real.',
    serversReadyTitle: 'Diretório de Servidores & Status',
    serversReadyDesc: 'Veja todos os seus servidores com o status ao vivo do bot e acesso direto ao painel.',
    overviewTitle: 'Resumo de Comando',
    overviewSubtitle: 'Resumo instantâneo da estrutura do servidor, bot e módulos ativos.',
    openTickets: 'Tickets Abertos',
    activeModules: 'Módulos Ativos',
    announcementsSent: 'Anúncios Enviados',
    auditRecords: 'Registros de Auditoria',
    recentEvents: 'Atividade Recente',
    quickShortcuts: 'Acesso Rápido',
    members: 'Membros',
    onlineNow: 'Online Agora',
    channelsCount: 'Canais',
    rolesCount: 'Cargos',
    ticketTitle: 'Sistema de Tickets com Prévia ao Vivo',
    ticketDesc: 'Personalize título, descrição, cores, imagem e botões antes de publicar no servidor.',
    protectionTitle: 'Escudo Anti-Nuke & Proteção',
    protectionDesc: 'Detecta exclusões anormais de canais e cargos com bloqueio de emergência imediato.',
    backupTitle: 'Centro de Backup & Restauração',
    backupDesc: 'Salve canais, categorias, cargos e permissões com restauração segura sem duplicações.',
    footerRights: '『 Comando Discord 』 · SABROBOT · Por 𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
  },
  vi: {
    brandTitle: '『 Trung Tâm Chỉ Huy Discord 』',
    brandSubtitle: 'Nền tảng quản trị và bảo vệ máy chủ Discord thông minh, an toàn và chuyên nghiệp.',
    founderName: '𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
    founderTag: 'BY CREATOR',
    founderBio: 'Nhà phát triển và sáng lập chính thức của nền tảng.',
    founderRoleNote: 'Kiến trúc sư trưởng hệ thống SABROBOT',
    communityTitle: '『 Cộng Đồng Chính Thức SABROBOT 』',
    communityDesc: 'Tham gia máy chủ cộng đồng chính thức để nhận hỗ trợ, trợ giúp và các cập nhật mới nhất.',
    communityBtn: 'Tham gia máy chủ Bot',
    communityHint: 'Cộng đồng và hỗ trợ chính thức',
    marketingPillar1: 'Sức mạnh kiểm soát, đẳng cấp quản trị.',
    marketingPillar1Desc: 'Công cụ toàn diện để điều hành máy chủ, phân quyền vai trò và quản lý cộng đồng dễ dàng.',
    marketingPillar2: 'Bảo vệ nâng cao cho máy chủ của bạn.',
    marketingPillar2Desc: 'Phát hiện tức thì hành vi xóa kênh, xóa vai trò bất thường và khóa khẩn cấp chỉ với một chạm.',
    marketingPillar3: 'Quản lý thông minh tại một nơi.',
    marketingPillar3Desc: 'Ticket xem trước trực tiếp, thẻ chào mừng hình ảnh, sao lưu và nhật ký đầy đủ.',
    marketingPillar4: 'An toàn, nhanh chóng và chuyên nghiệp.',
    marketingPillar4Desc: 'Kết nối chính thức với Discord trong khi bảo mật tuyệt đối các khóa trên máy chủ.',
    navGroupCommand: 'Chỉ Huy & AI',
    navGroupStore: 'Cửa Hàng & Kinh Tế',
    navGroupCommunity: 'Cộng Đồng & Tương Tác',
    navGroupAutomation: 'Tự Động Hóa & Tin Nhắn',
    navGroupSecurity: 'Quản Trị & Bảo Mật',
    navOverview: 'Tổng Quan',
    navAiControlCenter: 'Trung Tâm Điều Khiển & Chẩn Đoán AI',
    navAiServerManager: 'Quản Lý Máy Chủ Bằng AI',
    navAiBuilder: 'Tạo Máy Chủ AI',
    navAiAssistant: 'Trợ Lý AI',
    navAnalytics: 'Phân Tích & Giám Sát',
    navStore: 'Cửa Hàng Máy Chủ',
    navLevels: 'Cấp Độ & XP',
    navEconomy: 'Kinh Tế & Tiền Tệ',
    navGiveaways: 'Quay Thưởng',
    navSuggestions: 'Đề Xuất',
    navApplications: 'Đơn Đăng Ký',
    navReviews: 'Đánh Giá',
    navEvents: 'Sự Kiện & Nhắc Nhở',
    navWelcome: 'Chào Mừng & Tạm Biệt',
    navTickets: 'Hệ Thống Ticket',
    navAutoReplies: 'Tự Động Trả Lời',
    navCustomCommands: 'Lệnh Tùy Chỉnh',
    navAnnouncements: 'Thông Báo',
    navProtection: 'Bảo Vệ & Anti-Nuke',
    navModeration: 'Thành Viên & Kiểm Duyệt',
    navChannels: 'Quản Lý Kênh',
    navRoles: 'Vai Trò & Quyền Hạn',
    navLogs: 'Nhật Ký Đầy Đủ',
    navBackups: 'Sao Lưu & Khôi Phục',
    navOwnerSecret: 'OWNER SECRET ZONE',
    switchServer: 'Đổi Máy Chủ',
    servers: 'Máy Chủ',
    serverDashboard: 'Bảng Điều Khiển Máy Chủ',
    logout: 'Đăng Xuất',
    exitShort: 'Thoát',
    saveChanges: 'Lưu Thay Đổi',
    close: 'Đóng',
    cancel: 'Hủy',
    refresh: 'Làm Mới',
    delete: 'Xóa',
    preview: 'Xem Trước',
    openDashboard: 'Mở Bảng Điều Khiển',
    inviteBot: 'Thêm Bot',
    botConnected: 'Bot Đã Kết Nối',
    botNotAdded: 'Chưa Thêm Bot',
    ownerRole: 'Chủ Máy Chủ',
    managerRole: 'Quản Trị Viên',
    selectServerTitle: 'Chọn máy chủ Discord để quản lý',
    selectServerDesc: 'Các máy chủ bạn có quyền Chủ sở hữu hoặc Quản lý máy chủ được hiển thị bên dưới.',
    refreshServers: 'Làm Mới Danh Sách',
    searchServersPlaceholder: 'Tìm theo tên hoặc ID máy chủ...',
    filterAll: 'Tất Cả',
    filterConnected: 'Đã Kết Nối',
    filterNeedsBot: 'Cần Thêm Bot',
    noManageableServers: 'Không có máy chủ khả dụng',
    noManageableServersDesc: 'Hãy đảm bảo bạn có quyền Quản trị viên hoặc Quản lý máy chủ trên ít nhất một máy chủ Discord.',
    loginCta: 'Đăng nhập vào bảng điều khiển',
    loginShort: 'Đăng Nhập',
    loginConnecting: 'Đang mở cửa sổ Discord...',
    loginTitle: '『 Trung Tâm Chỉ Huy Discord 』',
    loginSubtitle: 'Nền tảng quản trị và bảo vệ máy chủ Discord thông minh, an toàn và chuyên nghiệp.',
    loginBadge: 'SABROBOT ROYAL COMMAND · Xác Thực Discord Chính Thức',
    loginInviteBtn: 'Mời Bot vào Máy Chủ',
    loginTrust1: 'Kết nối Discord mã hóa',
    loginTrust2: 'Sao lưu & khôi phục an toàn',
    loginTrust3: 'Tương thích hoàn hảo trên điện thoại',
    loginNavPillars: 'Điểm Mạnh',
    loginNavCommunity: 'Cộng Đồng',
    loginNavSystems: 'Hệ Thống',
    loginNavSecurity: 'Bảo Mật',
    loginNavSetup: 'Kết Nối Discord',
    capabilitiesHeading: 'Hệ thống toàn diện để quản lý máy chủ chuyên nghiệp',
    capabilitiesSubheading: 'Mọi mô-đun kết nối trực tiếp với Discord API cùng bản xem trước trực tiếp.',
    serversReadyTitle: 'Danh Sách Máy Chủ & Trạng Thái',
    serversReadyDesc: 'Xem tất cả máy chủ bạn quản lý cùng trạng thái kết nối bot theo thời gian thực.',
    overviewTitle: 'Tổng Quan Điều Hành',
    overviewSubtitle: 'Tóm tắt tức thời cấu trúc máy chủ, trạng thái bot và các mô-đun đang bật.',
    openTickets: 'Ticket Đang Mở',
    activeModules: 'Mô-đun Đang Bật',
    announcementsSent: 'Thông Báo Đã Gửi',
    auditRecords: 'Nhật Ký Kiểm Tra',
    recentEvents: 'Hoạt Động Gần Đây',
    quickShortcuts: 'Truy Cập Nhanh',
    members: 'Thành Viên',
    onlineNow: 'Đang Trực Tuyến',
    channelsCount: 'Kênh',
    rolesCount: 'Vai Trò',
    ticketTitle: 'Hệ Thống Ticket & Xem Trước Trực Tiếp',
    ticketDesc: 'Tùy chỉnh tiêu đề, mô tả, màu sắc, hình ảnh và nút bấm trước khi đăng lên máy chủ.',
    protectionTitle: 'Lá Chắn Chống Phá Hoại (Anti-Nuke)',
    protectionDesc: 'Phát hiện xóa kênh, xóa vai trò bất thường cùng tính năng khóa khẩn cấp ngay lập tức.',
    backupTitle: 'Trung Tâm Sao Lưu & Khôi Phục',
    backupDesc: 'Sao lưu kênh, danh mục, vai trò và quyền hạn với khả năng khôi phục an toàn không trùng lặp.',
    footerRights: '『 Trung Tâm Chỉ Huy Discord 』 · SABROBOT · Phát triển bởi 𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
  },
  en: {
    brandTitle: '『 Discord Command 』',
    brandSubtitle: 'Smart Command & Control Platform for Professional, Secure Discord Server Management.',
    founderName: '𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
    founderTag: 'BY CREATOR',
    founderBio: 'Official Platform Developer & Founder.',
    founderRoleNote: 'Lead Architect & Royal Founder of SABROBOT',
    communityTitle: '『 Official SABROBOT Community 』',
    communityDesc: 'Join our official community server for support, assistance, and the latest updates.',
    communityBtn: 'Join Bot Community Server',
    communityHint: 'Official Support & Community Hub',
    marketingPillar1: 'Power of Control, Prestige of Leadership.',
    marketingPillar1Desc: 'Comprehensive command tools to lead communities, orchestrate roles, and enforce clear governance.',
    marketingPillar2: 'Advanced Protection for Your Server.',
    marketingPillar2Desc: 'Real-time detection of abnormal deletions or permission escalations with instant Emergency Lockdown.',
    marketingPillar3: 'Smart Management From One Unified Place.',
    marketingPillar3Desc: 'Live-preview tickets, visual welcome cards, automated backups, and audit trails in one console.',
    marketingPillar4: 'Security, Speed, and Professionalism.',
    marketingPillar4Desc: 'Official Discord sign-in and direct API execution while keeping all server secrets isolated.',
    navGroupCommand: 'Command & AI',
    navGroupStore: 'Store & Economy',
    navGroupCommunity: 'Community & Engagement',
    navGroupAutomation: 'Automation & Messaging',
    navGroupSecurity: 'Administration & Security',
    navOverview: 'Overview',
    navAiControlCenter: 'AI Control Center & Diagnostics',
    navAiServerManager: 'AI Server Manager',
    navAiBuilder: 'AI Server Builder',
    navAiAssistant: 'AI Assistant',
    navAnalytics: 'Analytics & Monitoring',
    navStore: 'Server Store',
    navLevels: 'Levels & XP',
    navEconomy: 'Economy & Currency',
    navGiveaways: 'Giveaways',
    navSuggestions: 'Suggestions',
    navApplications: 'Applications',
    navReviews: 'Reviews',
    navEvents: 'Events & Reminders',
    navWelcome: 'Welcome & Leave',
    navTickets: 'Ticket System',
    navAutoReplies: 'Auto Replies',
    navCustomCommands: 'Custom Commands',
    navAnnouncements: 'Announcements',
    navProtection: 'Protection & Anti-Nuke',
    navModeration: 'Members & Warnings',
    navChannels: 'Channel Manager',
    navRoles: 'Roles & Permissions',
    navLogs: 'Audit Logs',
    navBackups: 'Server Backup & Restore',
    navOwnerSecret: 'OWNER SECRET ZONE',
    switchServer: 'Switch Server',
    servers: 'Servers',
    serverDashboard: 'Server Control Panel',
    logout: 'Sign Out',
    exitShort: 'Exit',
    saveChanges: 'Save Changes',
    close: 'Close',
    cancel: 'Cancel',
    refresh: 'Refresh',
    delete: 'Delete',
    preview: 'Preview',
    openDashboard: 'Open Dashboard',
    inviteBot: 'Add Bot',
    botConnected: 'Bot Connected',
    botNotAdded: 'Bot Not Added',
    ownerRole: 'Server Owner',
    managerRole: 'Server Manager',
    selectServerTitle: 'Select a Discord Server to Manage',
    selectServerDesc: 'Servers where you hold Owner or Manage Server permissions are listed below with live bot connection status.',
    refreshServers: 'Refresh Servers',
    searchServersPlaceholder: 'Search by server name or ID...',
    filterAll: 'All',
    filterConnected: 'Bot Connected',
    filterNeedsBot: 'Needs Setup',
    noManageableServers: 'No Manageable Servers Found',
    noManageableServersDesc: 'Make sure you hold Administrator or Manage Server permission in at least one Discord server.',
    loginCta: 'Sign in to Control Panel',
    loginShort: 'Sign In',
    loginConnecting: 'Opening Discord window...',
    loginTitle: '『 Discord Command 』',
    loginSubtitle: 'Smart Command & Control Platform for Professional, Secure Discord Server Management.',
    loginBadge: 'SABROBOT ROYAL COMMAND · Official Discord Authentication',
    loginInviteBtn: 'Invite Bot to Server',
    loginTrust1: 'Encrypted Discord Connection',
    loginTrust2: 'Safe Backup & Restore',
    loginTrust3: 'Android & Huawei Ready',
    loginNavPillars: 'Pillars',
    loginNavCommunity: 'Community',
    loginNavSystems: 'Systems',
    loginNavSecurity: 'Security',
    loginNavSetup: 'Discord Link',
    capabilitiesHeading: 'Integrated Royal Systems for Complete Server Control',
    capabilitiesSubheading: 'Every module connects directly to Discord API with live previews before deployment.',
    serversReadyTitle: 'Server Directory & Live Bot Status',
    serversReadyDesc: 'View all Discord servers you manage with real-time bot connection indicators and direct panel entry.',
    overviewTitle: 'Command Overview',
    overviewSubtitle: 'Live summary of your server structure, bot status, and active modules.',
    openTickets: 'Open Tickets',
    activeModules: 'Active Modules',
    announcementsSent: 'Announcements Sent',
    auditRecords: 'Audit Records',
    recentEvents: 'Recent Server Activity',
    quickShortcuts: 'Quick Module Access',
    members: 'Members',
    onlineNow: 'Online Now',
    channelsCount: 'Channels',
    rolesCount: 'Roles',
    ticketTitle: 'Luxury Ticket System & Live Preview',
    ticketDesc: 'Customize panel title, description, colors, banner image, department buttons, and preview open tickets before going live.',
    protectionTitle: 'Anti-Nuke & Sabotage Shield',
    protectionDesc: 'Detect abnormal channel/role deletions and dangerous permission shifts with one-tap Emergency Lockdown.',
    backupTitle: 'SERVER BACKUP & RESTORE Center',
    backupDesc: 'Automatic and manual snapshots of channels, categories, roles, overwrites, and settings with pre-restore preview and duplicate-free Safe Mode.',
    footerRights: '『 Discord Command 』 · SABROBOT Royal Suite · Built by 𝐉𝐎𝐊𝐄𝐑 | 𝐂𝐄𝐎',
  },
};

function normalizeLang(input: unknown): DashboardLang {
  if (
    input === 'ar' ||
    input === 'fr' ||
    input === 'zh' ||
    input === 'pt-BR' ||
    input === 'vi' ||
    input === 'en'
  ) {
    return input;
  }
  return 'ar';
}

interface I18nContextValue {
  lang: DashboardLang;
  dir: 'rtl' | 'ltr';
  setLang: (next: DashboardLang, syncServer?: boolean) => Promise<void>;
  hydrateUserLang: (userLang?: DashboardLang | string | null) => void;
  t: (key: string) => string;
  tx: (arText: string, zhText: string) => string;
  formatDate: (timestamp: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<DashboardLang>(() => {
    try {
      return normalizeLang(localStorage.getItem(STORAGE_KEY));
    } catch {
      return 'ar';
    }
  });

  const dir = LANG_META[lang].dir;

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang, dir]);

  const setLang = useCallback(async (next: DashboardLang, syncServer = true) => {
    const clean = normalizeLang(next);
    setLangState(clean);
    if (syncServer) {
      try {
        await apiFetch('/api/user/preferences', {
          method: 'PUT',
          body: JSON.stringify({ language: clean }),
        });
      } catch {
        // Ignore if guest / not logged in yet; localStorage still persists
      }
    }
  }, []);

  const hydrateUserLang = useCallback((userLang?: DashboardLang | string | null) => {
    if (
      userLang === 'ar' ||
      userLang === 'fr' ||
      userLang === 'zh' ||
      userLang === 'pt-BR' ||
      userLang === 'vi' ||
      userLang === 'en'
    ) {
      setLangState(userLang);
    }
  }, []);

  const t = useCallback(
    (key: string): string => {
      return TRANSLATIONS[lang]?.[key] || TRANSLATIONS.ar[key] || key;
    },
    [lang],
  );

  const tx = useCallback(
    (arText: string, zhText: string): string => {
      return lang === 'zh' ? zhText : arText;
    },
    [lang],
  );

  const formatDate = useCallback(
    (timestamp: number): string => {
      try {
        return new Intl.DateTimeFormat(LANG_META[lang].locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(timestamp));
      } catch {
        return new Date(timestamp).toLocaleString();
      }
    },
    [lang],
  );

  const value = useMemo(
    () => ({ lang, dir, setLang, hydrateUserLang, t, tx, formatDate }),
    [lang, dir, setLang, hydrateUserLang, t, tx, formatDate],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside LanguageProvider');
  }
  return ctx;
}

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const options: DashboardLang[] = ['ar', 'fr', 'zh', 'pt-BR', 'vi', 'en'];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const current = LANG_META[lang];

  return (
    <div ref={rootRef} className="relative inline-block shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Language"
        className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl border-[1.5px] border-[#D4AF37] bg-white hover:bg-[#FFFBF0] text-xs font-extrabold text-[#110D04] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs transition-colors"
      >
        <Globe className="w-3.5 h-3.5 text-[#B8860B] shrink-0" />
        <span className="leading-none">{current.flag}</span>
        <span>{compact ? current.short : current.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#9E7006] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Select Language"
          className="absolute end-0 mt-1.5 w-56 rounded-2xl border-[1.5px] border-[#D4AF37] bg-white p-1.5 shadow-[0_14px_34px_-12px_rgba(184,134,11,0.4)] z-50"
        >
          {options.map((code) => {
            const meta = LANG_META[code];
            const active = lang === code;
            return (
              <button
                key={code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  setOpen(false);
                  void setLang(code, true);
                }}
                className={`w-full min-h-[38px] px-3 py-2 rounded-xl text-xs font-extrabold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                  active
                    ? 'royal-gold-gradient text-white'
                    : 'text-[#110D04] hover:bg-[#FFFBF0] hover:text-[#9E7006]'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <span className="leading-none">{meta.flag}</span>
                  <span className="truncate">{meta.label}</span>
                </span>
                {active ? <Check className="w-3.5 h-3.5 shrink-0" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
