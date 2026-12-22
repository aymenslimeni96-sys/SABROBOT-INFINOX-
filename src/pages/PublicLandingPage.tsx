import { useEffect, useRef, useState } from 'react';
import {
  ArchiveRestore,
  Award,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  LogIn,
  ShieldAlert,
  Sparkles,
  Terminal,
  Ticket,
} from 'lucide-react';
import { apiFetch, isTrustedOAuthOrigin } from '../lib/api.ts';
import { ChinaFlagShowcase } from '../components/ChinaFlagShowcase.tsx';
import { StatusAlert } from '../components/UiPrimitives.tsx';
import { LanguageSwitcher, useI18n } from '../lib/i18n.tsx';
import type { DashboardLang, SystemStatus } from '../types.ts';

const FALLBACK_BOT_INVITE_URL =
  'https://discord.com/oauth2/authorize?client_id=1582869898319757497&permissions=8&scope=bot%20applications.commands';
const COMMUNITY_SERVER_URL = 'https://discord.gg/pSn3UapGA';

interface PublicPageContent {
  navFeatures: string;
  navSystems: string;
  navSetup: string;
  navCommunity: string;
  addBotFull: string;
  dashboardLoginFull: string;
  dashboardLoginShort: string;
  heroBadge: string;
  heroHeadingSuffix: string;
  heroDesc: string;
  exploreFeatures: string;
  trust1: string;
  trust2: string;
  trust3: string;
  communityTag: string;
  communityTitle: string;
  communityDesc: string;
  communityBtn: string;
  identityTagline: string;
  identityHighlight1: string;
  identityHighlight2: string;
  identityHighlight3: string;
  featuresEyebrow: string;
  featuresHeading: string;
  featuresSubheading: string;
  features: Array<{ title: string; desc: string }>;
  setupEyebrow: string;
  setupHeading: string;
  steps: Array<{ title: string; desc: string }>;
  footerSupport: string;
}

const PUBLIC_CONTENT: Record<DashboardLang, PublicPageContent> = {
  ar: {
    navFeatures: 'المميزات',
    navSystems: 'الأنظمة',
    navSetup: 'كيف يبدأ البوت',
    navCommunity: 'مجتمع الدعم',
    addBotFull: 'إضافة SABROBOT إلى Discord',
    dashboardLoginFull: 'تسجيل الدخول إلى لوحة التحكم',
    dashboardLoginShort: 'تسجيل الدخول',
    heroBadge: 'منصة متطورة لإدارة وحماية مجتمعات Discord',
    heroHeadingSuffix: 'إدارة وحماية مجتمعات Discord باحترافية',
    heroDesc:
      'حل شامل لإدارة وتطوير سيرفرات ديسكورد باحترافية؛ يجمع بين بطاقات الترحيب المصوّرة، نظام التذاكر التفاعلي، الحماية المتقدمة ضد التخريب، والنسخ الاحتياطي السريع في بوت واحد سريع ومستقر.',
    exploreFeatures: 'استكشف المميزات',
    trust1: 'دعم متعدد اللغات',
    trust2: 'أوامر سلاش /help',
    trust3: 'حماية ونسخ احتياطي',
    communityTag: 'سيرفر المجتمع والدعم',
    communityTitle: '『 مجتمع SABROBOT الرسمي 』',
    communityDesc: 'انضم إلى مجتمعنا الرسمي للحصول على الدعم والمساعدة وآخر التحديثات.',
    communityBtn: 'الانضمام إلى سيرفر البوت',
    identityTagline: 'إدارة ذكية · حماية شاملة',
    identityHighlight1: 'تذاكر تفاعلية متطورة مع استلام فوري لفريق الدعم',
    identityHighlight2: 'درع حماية ذكي ومكافحة التخريب ونسخ احتياطي فوري',
    identityHighlight3: 'بطاقات ترحيب مصوّرة ونظام مستويات ومتجر وفعاليات',
    featuresEyebrow: 'مميزات البوت',
    featuresHeading: 'كل ما يحتاجه سيرفرك في بوت واحد متطور',
    featuresSubheading:
      'أنظمة مترابطة تعمل بسلاسة لتنظيم مجتمعك ورفع مستوى التفاعل وحماية القنوات والرتب على مدار الساعة.',
    features: [
      {
        title: 'نظام التذاكر التفاعلي',
        desc: 'لوحات تذاكر احترافية بأزرار متعددة الأقسام واستلام فوري من فريق الدعم مع حفظ كامل المحادثات.',
      },
      {
        title: 'درع الحماية ومكافحة التخريب',
        desc: 'رصد ذكي وفوري لمحاولات حذف القنوات والرتب والتغييرات الخطيرة مع إجراءات حماية تلقائية للسيرفر.',
      },
      {
        title: 'النسخ الاحتياطي والاستعادة',
        desc: 'حفظ بنية القنوات والتصنيفات والرتب والصلاحيات واستعادتها بدقة دون إنشاء عناصر مكررة.',
      },
      {
        title: 'بطاقات الترحيب والمغادرة المصوّرة',
        desc: 'تصميم بطاقات ترحيب فاخرة تحمل اسم العضو وصورته الشخصية مع خلفيات وإطارات قابلة للتخصيص.',
      },
      {
        title: 'أوامر شات سريعة وردود تلقائية',
        desc: 'أوامر سلاش سريعة مثل /help، ردود تلقائية ذكية، وإدارة مرنة للقنوات والرتب.',
      },
      {
        title: 'المستويات والمتجر والفعاليات',
        desc: 'نظام خبرة XP وعملات، متجر جوائز ورتب، سحوبات هدايا، اقتراحات تفاعلية، وتقييمات الأعضاء.',
      },
    ],
    setupEyebrow: 'بدء التشغيل السريع',
    setupHeading: 'أضف SABROBOT إلى سيرفرك خلال ثوانٍ',
    steps: [
      {
        title: 'أضف البوت إلى سيرفرك',
        desc: 'اضغط على زر إضافة SABROBOT واختر السيرفر الذي ترغب بإدارته من قائمة Discord.',
      },
      {
        title: 'فعّل الصلاحيات الأساسية',
        desc: 'امنح البوت الصلاحيات اللازمة لتشغيل الترحيب والتذاكر والحماية والأوامر داخل القنوات.',
      },
      {
        title: 'ابدأ الاستخدام فوراً',
        desc: 'اكتب /help في شات السيرفر لاستعراض جميع أوامر SABROBOT والبدء بتنظيم مجتمعك.',
      },
    ],
    footerSupport: 'سيرفر الدعم الرسمي',
  },
  fr: {
    navFeatures: 'Fonctionnalités',
    navSystems: 'Systèmes',
    navSetup: 'Démarrage rapide',
    navCommunity: 'Communauté',
    addBotFull: 'Ajouter SABROBOT à Discord',
    dashboardLoginFull: 'Connexion au tableau de bord',
    dashboardLoginShort: 'Connexion',
    heroBadge: 'Bot avancé pour gérer et protéger vos serveurs Discord',
    heroHeadingSuffix: 'Gestion et protection avancée pour Discord',
    heroDesc:
      'Une solution complète pour administrer vos communautés Discord avec professionnalisme : cartes de bienvenue générées, tickets interactifs, protection anti-raid et sauvegardes instantanées.',
    exploreFeatures: 'Découvrir les fonctions',
    trust1: 'Support multilingue',
    trust2: 'Commandes slash /help',
    trust3: 'Protection & sauvegardes',
    communityTag: 'Serveur officiel d’entraide',
    communityTitle: '『 Communauté Officielle SABROBOT 』',
    communityDesc: 'Rejoignez notre serveur officiel pour obtenir de l’aide, du support et les dernières mises à jour.',
    communityBtn: 'Rejoindre le serveur du bot',
    identityTagline: 'Gestion intelligente · Protection totale',
    identityHighlight1: 'Tickets interactifs avec prise en charge rapide par le staff',
    identityHighlight2: 'Bouclier anti-sabotage intelligent et sauvegardes immédiates',
    identityHighlight3: 'Cartes de bienvenue personnalisées, niveaux, boutique et concours',
    featuresEyebrow: 'Fonctionnalités',
    featuresHeading: 'Tout ce dont votre serveur a besoin en un seul bot',
    featuresSubheading:
      'Des systèmes connectés qui fonctionnent ensemble pour organiser votre communauté et protéger vos salons 24h/24.',
    features: [
      {
        title: 'Système de tickets interactif',
        desc: 'Panneaux de tickets élégants avec boutons par catégorie, prise en charge rapide et archivage complet.',
      },
      {
        title: 'Bouclier de protection Anti-Nuke',
        desc: 'Détection immédiate des suppressions de salons ou de rôles avec verrouillage automatique de sécurité.',
      },
      {
        title: 'Sauvegarde & Restauration',
        desc: 'Enregistrez salons, catégories, rôles et permissions puis restaurez-les proprement sans doublons.',
      },
      {
        title: 'Cartes de bienvenue en image',
        desc: 'Créez des cartes visuelles raffinées avec le pseudo et l’avatar de chaque nouveau membre.',
      },
      {
        title: 'Commandes rapides & réponses auto',
        desc: 'Commandes slash intuitives comme /help, réponses automatiques et gestion complète des rôles.',
      },
      {
        title: 'Niveaux, boutique & événements',
        desc: 'Système d’XP et de monnaie, boutique de rôles, concours, suggestions et avis des membres.',
      },
    ],
    setupEyebrow: 'Démarrage rapide',
    setupHeading: 'Ajoutez SABROBOT à votre serveur en quelques secondes',
    steps: [
      {
        title: 'Invitez le bot sur votre serveur',
        desc: 'Cliquez sur Ajouter SABROBOT et choisissez le serveur Discord à gérer.',
      },
      {
        title: 'Accordez les permissions essentielles',
        desc: 'Autorisez les permissions nécessaires pour la bienvenue, les tickets, la protection et les commandes.',
      },
      {
        title: 'Utilisez-le immédiatement',
        desc: 'Tapez /help dans votre salon Discord pour découvrir toutes les commandes disponibles.',
      },
    ],
    footerSupport: 'Serveur de support officiel',
  },
  zh: {
    navFeatures: '核心功能',
    navSystems: '功能系统',
    navSetup: '快速开始',
    navCommunity: '官方社区',
    addBotFull: '将 SABROBOT 添加到 Discord',
    dashboardLoginFull: '登录控制面板',
    dashboardLoginShort: '登录',
    heroBadge: '专业管理与保护 Discord 社区的智能机器人',
    heroHeadingSuffix: '专业 Discord 社区管理与安全护盾',
    heroDesc:
      '集可视化欢迎卡片、交互式多部门工单、高阶反破坏安全护盾以及服务器快速备份恢复于一体的高效 Discord 机器人。',
    exploreFeatures: '探索功能',
    trust1: '多语言支持',
    trust2: '斜杠指令 /help',
    trust3: '安全防护与备份',
    communityTag: '官方技术支持社区',
    communityTitle: '『 SABROBOT 官方社区 』',
    communityDesc: '加入我们的官方社区服务器，获取技术支持、使用帮助与最新功能更新。',
    communityBtn: '加入机器人官方服务器',
    identityTagline: '智慧管理 · 全面防护',
    identityHighlight1: '高阶交互式工单，支持客服团队一键快速认领',
    identityHighlight2: '智能防破坏安全护盾与服务器即时快照备份',
    identityHighlight3: '定制欢迎图片卡片、等级系统、商店与抽奖活动',
    featuresEyebrow: '核心亮点',
    featuresHeading: '一个全能机器人满足服务器全部需求',
    featuresSubheading: '多系统协同运作，全天候提升社区活跃度并保护频道与身份组安全。',
    features: [
      {
        title: '交互式工单系统',
        desc: '支持多分类按钮面板、客服一键认领处理与完整对话归档记录。',
      },
      {
        title: '反破坏安全护盾 (Anti-Nuke)',
        desc: '实时侦测异常删频道、删身份组或高危权限操作并自动触发安全锁定。',
      },
      {
        title: '服务器备份与恢复',
        desc: '精准保存频道、分组、身份组及权限规则，恢复时绝不重复创建。',
      },
      {
        title: '欢迎与离开图片卡片',
        desc: '自动生成带有成员头像与昵称的精美欢迎图像，支持多样背景模板。',
      },
      {
        title: '快捷聊天指令与自动回复',
        desc: '内置 /help 斜杠指令、关键词自动回复以及灵活的频道身份组管理。',
      },
      {
        title: '等级经验、商店与活动',
        desc: '包含 XP 等级、虚拟货币商店、抽奖活动、成员建议投票与评价系统。',
      },
    ],
    setupEyebrow: '快速部署',
    setupHeading: '几秒钟即可将 SABROBOT 添加至服务器',
    steps: [
      {
        title: '邀请机器人加入',
        desc: '点击“将 SABROBOT 添加到 Discord”，选择您要管理的服务器。',
      },
      {
        title: '授予基础权限',
        desc: '开启欢迎卡片、工单、安全护盾与指令运行所需的核心权限。',
      },
      {
        title: '立即开始使用',
        desc: '在服务器频道输入 /help 即可查看 SABROBOT 全部指令并开始管理。',
      },
    ],
    footerSupport: '官方支持服务器',
  },
  'pt-BR': {
    navFeatures: 'Recursos',
    navSystems: 'Sistemas',
    navSetup: 'Como começar',
    navCommunity: 'Comunidade',
    addBotFull: 'Adicionar SABROBOT ao Discord',
    dashboardLoginFull: 'Entrar no painel',
    dashboardLoginShort: 'Entrar',
    heroBadge: 'Bot avançado para gerenciar e proteger comunidades Discord',
    heroHeadingSuffix: 'Gestão e proteção profissional para Discord',
    heroDesc:
      'Solução completa para administrar servidores Discord com eficiência: cartões de boas-vindas com imagem, tickets interativos, proteção anti-ataque e backups instantâneos.',
    exploreFeatures: 'Explorar Recursos',
    trust1: 'Suporte multilíngue',
    trust2: 'Comandos /help',
    trust3: 'Proteção e backup',
    communityTag: 'Servidor oficial de suporte',
    communityTitle: '『 Comunidade Oficial SABROBOT 』',
    communityDesc: 'Entre no nosso servidor oficial para suporte, ajuda e atualizações recentes.',
    communityBtn: 'Entrar no servidor do bot',
    identityTagline: 'Gestão inteligente · Proteção completa',
    identityHighlight1: 'Tickets interativos avançados com atendimento rápido da equipe',
    identityHighlight2: 'Escudo inteligente contra sabotagem e backup instantâneo',
    identityHighlight3: 'Cartões de boas-vindas, níveis XP, loja e sorteios',
    featuresEyebrow: 'Recursos do Bot',
    featuresHeading: 'Tudo o que seu servidor precisa em um único bot',
    featuresSubheading:
      'Sistemas integrados para organizar sua comunidade, aumentar o engajamento e proteger canais e cargos 24/7.',
    features: [
      {
        title: 'Sistema de Tickets Interativo',
        desc: 'Painéis elegantes com botões por setor, atendimento rápido da equipe e histórico salvo.',
      },
      {
        title: 'Escudo Anti-Nuke e Segurança',
        desc: 'Detecção imediata de exclusões suspeitas de canais e cargos com bloqueio automático.',
      },
      {
        title: 'Backup e Restauração',
        desc: 'Salve canais, categorias, cargos e permissões para restaurar com precisão e sem duplicatas.',
      },
      {
        title: 'Cartões de Boas-vindas em Imagem',
        desc: 'Crie cartões personalizados com nome e avatar de cada novo membro no servidor.',
      },
      {
        title: 'Comandos Rápidos e Respostas Auto',
        desc: 'Comandos slash como /help, respostas automáticas inteligentes e gestão de cargos.',
      },
      {
        title: 'Níveis, Loja e Eventos',
        desc: 'Sistema de XP e economia, loja de cargos, sorteios, sugestões interativas e avaliações.',
      },
    ],
    setupEyebrow: 'Início Rápido',
    setupHeading: 'Adicione o SABROBOT ao seu servidor em segundos',
    steps: [
      {
        title: 'Adicione o bot ao servidor',
        desc: 'Clique em Adicionar SABROBOT e escolha o servidor Discord que deseja gerenciar.',
      },
      {
        title: 'Ative as permissões essenciais',
        desc: 'Conceda as permissões necessárias para boas-vindas, tickets, proteção e comandos.',
      },
      {
        title: 'Comece a usar agora',
        desc: 'Digite /help no chat do servidor para ver todos os comandos do SABROBOT.',
      },
    ],
    footerSupport: 'Servidor Oficial de Suporte',
  },
  vi: {
    navFeatures: 'Tính năng',
    navSystems: 'Hệ thống',
    navSetup: 'Bắt đầu nhanh',
    navCommunity: 'Cộng đồng',
    addBotFull: 'Thêm SABROBOT vào Discord',
    dashboardLoginFull: 'Đăng nhập bảng điều khiển',
    dashboardLoginShort: 'Đăng nhập',
    heroBadge: 'Bot quản lý và bảo vệ cộng đồng Discord chuyên nghiệp',
    heroHeadingSuffix: 'Quản lý & bảo vệ máy chủ Discord toàn diện',
    heroDesc:
      'Giải pháp toàn diện để vận hành máy chủ Discord mượt mà: thẻ chào mừng hình ảnh, hệ thống ticket tương tác, lá chắn chống phá hoại và sao lưu tức thì trong một bot ổn định.',
    exploreFeatures: 'Khám phá tính năng',
    trust1: 'Hỗ trợ đa ngôn ngữ',
    trust2: 'Lệnh slash /help',
    trust3: 'Bảo vệ & sao lưu',
    communityTag: 'Máy chủ cộng đồng & hỗ trợ',
    communityTitle: '『 Cộng Đồng Chính Thức SABROBOT 』',
    communityDesc: 'Tham gia máy chủ cộng đồng chính thức để nhận hỗ trợ, trợ giúp và các cập nhật mới nhất.',
    communityBtn: 'Tham gia máy chủ Bot',
    identityTagline: 'Quản lý thông minh · Bảo vệ toàn diện',
    identityHighlight1: 'Ticket tương tác hiện đại với nhận xử lý tức thì cho đội ngũ hỗ trợ',
    identityHighlight2: 'Lá chắn chống phá hoại thông minh và sao lưu nhanh chóng',
    identityHighlight3: 'Thẻ chào mừng hình ảnh, cấp độ XP, cửa hàng và sự kiện',
    featuresEyebrow: 'Tính năng nổi bật',
    featuresHeading: 'Mọi thứ máy chủ của bạn cần trong một bot duy nhất',
    featuresSubheading:
      'Các hệ thống liên kết mượt mà giúp tổ chức cộng đồng, tăng tương tác và bảo vệ kênh 24/7.',
    features: [
      {
        title: 'Hệ thống Ticket tương tác',
        desc: 'Bảng tạo ticket chuyên nghiệp theo từng mục, hỗ trợ nhận nhanh và lưu lịch sử hội thoại.',
      },
      {
        title: 'Lá chắn bảo vệ Anti-Nuke',
        desc: 'Phát hiện tức thì hành vi xóa kênh, xóa vai trò nguy hiểm và tự động khóa bảo vệ.',
      },
      {
        title: 'Sao lưu & Khôi phục máy chủ',
        desc: 'Lưu toàn bộ cấu trúc kênh, danh mục, vai trò và quyền hạn để khôi phục chính xác không trùng lặp.',
      },
      {
        title: 'Thẻ chào mừng & tạm biệt bằng ảnh',
        desc: 'Tạo thẻ hình ảnh sang trọng hiển thị tên và ảnh đại diện của thành viên mới.',
      },
      {
        title: 'Lệnh chat nhanh & trả lời tự động',
        desc: 'Hỗ trợ lệnh slash /help, tự động trả lời thông minh và quản lý kênh, vai trò linh hoạt.',
      },
      {
        title: 'Cấp độ, cửa hàng & quay thưởng',
        desc: 'Hệ thống XP và tiền tệ, cửa hàng vai trò, giveaway, đề xuất tương tác và đánh giá.',
      },
    ],
    setupEyebrow: 'Thiết lập nhanh',
    setupHeading: 'Thêm SABROBOT vào máy chủ chỉ trong vài giây',
    steps: [
      {
        title: 'Thêm bot vào máy chủ',
        desc: 'Nhấn Thêm SABROBOT vào Discord và chọn máy chủ bạn muốn quản lý.',
      },
      {
        title: 'Cấp các quyền cơ bản',
        desc: 'Cấp quyền cần thiết để chạy chào mừng, ticket, bảo vệ và các lệnh trong kênh.',
      },
      {
        title: 'Bắt đầu sử dụng ngay',
        desc: 'Gõ /help trong kênh chat để xem toàn bộ lệnh của SABROBOT và bắt đầu quản lý.',
      },
    ],
    footerSupport: 'Máy chủ hỗ trợ chính thức',
  },
  en: {
    navFeatures: 'Features',
    navSystems: 'Systems',
    navSetup: 'Quick Start',
    navCommunity: 'Community',
    addBotFull: 'Add SABROBOT to Discord',
    dashboardLoginFull: 'Sign in to Dashboard',
    dashboardLoginShort: 'Sign In',
    heroBadge: 'Advanced Bot for Managing & Protecting Discord Communities',
    heroHeadingSuffix: 'Professional Discord Management & Protection',
    heroDesc:
      'An all-in-one solution to grow and safeguard Discord servers: custom image welcome cards, interactive multi-department tickets, anti-nuke defense, and instant backups.',
    exploreFeatures: 'Explore Features',
    trust1: 'Multi-language support',
    trust2: 'Slash commands /help',
    trust3: 'Protection & backups',
    communityTag: 'Official Community & Support Server',
    communityTitle: '『 Official SABROBOT Community 』',
    communityDesc: 'Join our official community server for support, assistance, and the latest updates.',
    communityBtn: 'Join Bot Community Server',
    identityTagline: 'Smart Management · Complete Protection',
    identityHighlight1: 'Advanced interactive tickets with instant staff claiming',
    identityHighlight2: 'Smart anti-sabotage shield and instant server backups',
    identityHighlight3: 'Visual welcome cards, XP levels, store, and giveaways',
    featuresEyebrow: 'Bot Features',
    featuresHeading: 'Everything Your Server Needs in One Bot',
    featuresSubheading:
      'Connected systems built to organize your community, boost engagement, and protect channels 24/7.',
    features: [
      {
        title: 'Interactive Ticket System',
        desc: 'Clean multi-button ticket panels with instant staff claim and complete transcript archiving.',
      },
      {
        title: 'Anti-Nuke Protection Shield',
        desc: 'Real-time detection of dangerous channel or role deletions with automatic server lockdown.',
      },
      {
        title: 'Backup & Restore Center',
        desc: 'Capture channels, categories, roles, and overwrites and restore accurately without duplicates.',
      },
      {
        title: 'Visual Welcome & Leave Cards',
        desc: 'Generate sleek welcome cards featuring each member’s avatar and username.',
      },
      {
        title: 'Fast Commands & Auto Replies',
        desc: 'Instant slash commands like /help, smart auto-responders, and channel/role controls.',
      },
      {
        title: 'Levels, Store & Giveaways',
        desc: 'XP leveling, virtual economy shop, live giveaways, voting suggestions, and member reviews.',
      },
    ],
    setupEyebrow: 'Quick Start',
    setupHeading: 'Add SABROBOT to Your Server in Seconds',
    steps: [
      {
        title: 'Invite the bot to your server',
        desc: 'Click Add SABROBOT to Discord and pick the server you want to manage.',
      },
      {
        title: 'Enable core permissions',
        desc: 'Grant permissions needed for welcome cards, tickets, protection, and commands.',
      },
      {
        title: 'Start using right away',
        desc: 'Type /help in your server chat to browse all SABROBOT commands.',
      },
    ],
    footerSupport: 'Official Support Server',
  },
};

const FEATURE_ICONS = [Ticket, ShieldAlert, ArchiveRestore, ImageIcon, Terminal, Award];

function DiscordMarkIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z" />
    </svg>
  );
}

function PublicBrandMark({ size = 38 }: { size?: number }) {
  const [failed, setFailed] = useState(false);

  const handleOpenOwner = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    window.dispatchEvent(new CustomEvent('sabrobot:open-owner'));
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleOpenOwner}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          handleOpenOwner(e);
        }
      }}
      title="SABROBOT (اضغط لفتح لوحة المالك / Owner Panel)"
      aria-label="SABROBOT Emblem - Open Owner Panel"
      className="flex items-center gap-2.5 shrink-0 cursor-pointer select-none group transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#B8860B] rounded-xl"
    >
      {!failed ? (
        <img
          src="/sabrobot-emblem.jpg"
          alt="SABROBOT"
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={{ width: size, height: size }}
          className="rounded-xl object-cover border-[1.5px] border-[#D4AF37] bg-white shrink-0 shadow-[0_4px_14px_-4px_rgba(212,175,55,0.45)] group-hover:border-[#9E7006] group-hover:shadow-[0_4px_16px_-2px_rgba(212,175,55,0.6)] transition-all"
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="rounded-xl royal-gold-gradient flex items-center justify-center text-white font-display font-extrabold shrink-0 shadow-[0_4px_14px_-4px_rgba(212,175,55,0.45)]"
        >
          S
        </div>
      )}
      <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
        <span className="font-display text-lg font-extrabold tracking-tight text-[#110D04] group-hover:text-[#9E7006] transition-colors">
          SABROBOT
        </span>
        <span className="text-base leading-none select-none" aria-label="China">
          🇨🇳
        </span>
      </div>
    </div>
  );
}

export function PublicLandingPage({
  systemStatus,
  isAuthenticated = false,
  onAuthenticated,
  onEnterDashboard,
}: {
  systemStatus: SystemStatus | null;
  isAuthenticated?: boolean;
  onAuthenticated: () => void | Promise<void>;
  onEnterDashboard?: () => void;
}) {
  const { lang, dir, t } = useI18n();
  const copy = PUBLIC_CONTENT[lang] || PUBLIC_CONTENT.ar;
  const botInviteUrl = systemStatus?.inviteBaseUrl || FALLBACK_BOT_INVITE_URL;
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError(null);
        void onAuthenticated();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError(
          event.data.error ||
            (lang === 'zh'
              ? '无法完成 Discord 登录授权。'
              : lang === 'fr'
                ? 'Impossible de finaliser la connexion via Discord.'
                : lang === 'pt-BR'
                  ? 'Não foi possível concluir o login pelo Discord.'
                  : lang === 'vi'
                    ? 'Không thể hoàn tất đăng nhập qua Discord.'
                    : lang === 'en'
                      ? 'Could not complete Discord sign-in.'
                      : 'تعذر إتمام تسجيل الدخول عبر Discord.'),
        );
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [lang, onAuthenticated]);

  const handleDiscordLogin = async () => {
    if (isAuthenticated && onEnterDashboard) {
      onEnterDashboard();
      return;
    }
    setAuthError(null);
    setConnecting(true);
    try {
      const { url } = await apiFetch<{ url: string }>('/api/auth/url');
      const popup = window.open(url, 'sabrobot_discord_oauth', 'width=540,height=720');
      if (!popup) {
        setConnecting(false);
        setAuthError(
          lang === 'zh'
            ? '请在浏览器中允许弹出窗口以完成 Discord 登录。'
            : lang === 'fr'
              ? 'Veuillez autoriser les fenêtres contextuelles (pop-ups) pour vous connecter via Discord.'
              : lang === 'pt-BR'
                ? 'Permita pop-ups no navegador para concluir o login via Discord.'
                : lang === 'vi'
                  ? 'Vui lòng cho phép cửa sổ bật lên (Popups) để hoàn tất đăng nhập Discord.'
                  : lang === 'en'
                    ? 'Please allow browser popups to complete Discord sign-in.'
                    : 'يرجى السماح بالنوافذ المنبثقة (Popups) في المتصفح لإتمام تسجيل الدخول عبر Discord.',
        );
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const status = await apiFetch<{ connected: boolean }>('/api/auth/status');
          if (status.connected) {
            void onAuthenticated();
          }
        } catch {
          // Ignore transient close check error
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setAuthError(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Error connecting to Discord authentication.'
            : 'حدث خطأ أثناء الاتصال بخدمة المصادقة.',
      );
    }
  };

  return (
    <div id="top" dir={dir} lang={lang} className="min-h-screen bg-white text-[#110D04] flex flex-col">
      {/* Clean Top Bar with Language Switcher & Direct Discord Login */}
      <header className="w-full border-b-[1.5px] border-[#D4AF37] bg-white/95 backdrop-blur-xs sticky top-0 z-30 shadow-[0_4px_20px_-10px_rgba(212,175,55,0.25)]">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6">
          <div className="whitespace-nowrap shrink-0">
            <PublicBrandMark size={36} />
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-bold text-[#382B10]">
            <a href="#features" className="hover:text-[#9E7006] transition-colors whitespace-nowrap shrink-0">
              {copy.navFeatures}
            </a>
            <a href="#systems" className="hover:text-[#9E7006] transition-colors whitespace-nowrap shrink-0">
              {copy.navSystems}
            </a>
            <a href="#security" className="hover:text-[#9E7006] transition-colors whitespace-nowrap shrink-0">
              {copy.navSetup}
            </a>
            <a href="#community" className="hover:text-[#9E7006] transition-colors whitespace-nowrap shrink-0">
              {copy.navCommunity}
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={() => void handleDiscordLogin()}
              disabled={connecting}
              className="royal-gold-gradient min-h-[38px] sm:min-h-[42px] px-3 sm:px-5 py-1.5 sm:py-2 rounded-xl border border-[#8F6300]/70 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer disabled:opacity-70"
            >
              {connecting ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <LogIn className="w-4 h-4 shrink-0" />}
              <span className="hidden sm:inline">{connecting ? t('loginConnecting') : copy.dashboardLoginFull}</span>
              <span className="sm:hidden">{connecting ? '...' : copy.dashboardLoginShort}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 bg-white">
        <section className="max-w-6xl mx-auto px-4 sm:px-8 pt-10 sm:pt-14 pb-6 space-y-8 sm:space-y-10">
          {/* Hero Editorial Copy & Primary Invite CTA */}
          <div className="max-w-3xl space-y-6">
            <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#9E7006]">
              <Sparkles className="w-4 h-4 text-[#B8860B] shrink-0" />
              <span>{copy.heroBadge}</span>
            </div>

            <h1 className="font-display text-[clamp(2rem,4.3vw,3.35rem)] font-extrabold text-[#110D04] leading-[1.2] tracking-tight">
              <span className="royal-gold-text">SABROBOT</span> — {copy.heroHeadingSuffix}
            </h1>

            <div className="w-24 h-1.5 rounded-full royal-gold-gradient" />

            <p className="text-base sm:text-lg font-medium text-[#382B10] leading-relaxed">
              {copy.heroDesc}
            </p>

            {authError ? <StatusAlert type="error" message={authError} onDismiss={() => setAuthError(null)} /> : null}

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleDiscordLogin()}
                disabled={connecting}
                className="royal-gold-gradient min-h-[48px] px-7 py-3 rounded-xl border border-[#8F6300]/70 text-white text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 transition-all cursor-pointer disabled:opacity-70"
              >
                {connecting ? <Loader2 className="w-5 h-5 shrink-0 animate-spin" /> : <LogIn className="w-5 h-5 shrink-0" />}
                <span>{connecting ? t('loginConnecting') : copy.dashboardLoginFull}</span>
              </button>

              <a
                href="#features"
                className="min-h-[48px] px-6 py-3 rounded-xl border-2 border-[#D4AF37] bg-white text-sm sm:text-base font-extrabold text-[#110D04] hover:bg-[#FFFBF0] hover:border-[#9E7006] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <span>{copy.exploreFeatures}</span>
              </a>

              <a
                href={botInviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-6 py-3 rounded-xl border-2 border-[#D4AF37]/80 bg-[#FFFDF6] text-sm sm:text-base font-extrabold text-[#9E7006] hover:bg-[#FFF6D6] hover:border-[#9E7006] inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <DiscordMarkIcon className="w-5 h-5 shrink-0" />
                <span>{copy.addBotFull}</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </a>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm font-bold text-[#382B10]">
              <span>{copy.trust1}</span>
              <span className="text-[#D4AF37]" aria-hidden="true">·</span>
              <span>{copy.trust2}</span>
              <span className="text-[#D4AF37]" aria-hidden="true">·</span>
              <span>{copy.trust3}</span>
            </div>
          </div>

          {/* Official Bot Community Support Server (Above Flag) */}
          <div id="community" className="royal-community-card rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-14 h-14 rounded-2xl royal-gold-gradient border border-[#8F6300]/50 flex items-center justify-center shrink-0">
                <DiscordMarkIcon className="w-7 h-7 text-white" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <div className="text-xs font-extrabold text-[#9E7006]">{copy.communityTag}</div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#110D04]">
                  {copy.communityTitle}
                </h2>
                <p className="text-sm sm:text-base font-medium text-[#382B10] leading-relaxed max-w-2xl">
                  {copy.communityDesc}
                </p>
              </div>
            </div>

            <a
              href={COMMUNITY_SERVER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="royal-gold-gradient min-h-[48px] px-7 py-3 rounded-xl border border-[#8F6300]/70 text-white text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 transition-all"
            >
              <DiscordMarkIcon className="w-5 h-5 shrink-0" />
              <span>{copy.communityBtn}</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          </div>
        </section>

        {/* Standalone Floating 3D Waving China Flag Showcase */}
        <div className="max-w-6xl mx-auto px-4 sm:px-8">
          <ChinaFlagShowcase />
        </div>

        {/* Compact Royal Bot Identity Showcase (Below Flag) */}
        <section className="max-w-6xl mx-auto px-4 sm:px-8 pb-10 sm:pb-12">
          <div className="royal-card rounded-3xl p-6 sm:p-8 bg-white space-y-5">
            <div className="flex flex-col items-start gap-2.5">
              <PublicBrandMark size={48} />
              <span className="text-xs sm:text-sm font-extrabold text-[#9E7006]">
                {copy.identityTagline}
              </span>
            </div>

            <div className="border-t border-[#D4AF37]/40 pt-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-sm font-semibold text-[#382B10]">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#B8860B] shrink-0" />
                <span>{copy.identityHighlight1}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#B8860B] shrink-0" />
                <span>{copy.identityHighlight2}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#B8860B] shrink-0" />
                <span>{copy.identityHighlight3}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Organized Features Grid */}
        <section id="features" className="border-t-[1.5px] border-[#D4AF37] bg-white py-12 sm:py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-8 space-y-8">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-extrabold text-[#9E7006]">{copy.featuresEyebrow}</div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#110D04]">
                {copy.featuresHeading}
              </h2>
              <p className="text-sm sm:text-base font-medium text-[#382B10] leading-relaxed">
                {copy.featuresSubheading}
              </p>
            </div>

            <div id="systems" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {copy.features.map((item, idx) => {
                const Icon = FEATURE_ICONS[idx] || Sparkles;
                const num = `0${idx + 1}`;
                return (
                  <div
                    key={num}
                    className="royal-card rounded-2xl p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-xs font-extrabold text-[#B8860B] tabular-nums">
                        {num}
                      </span>
                      <div className="w-11 h-11 rounded-xl royal-gold-gradient flex items-center justify-center text-white shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                    </div>
                    <div>
                      <h3 className="font-display text-lg font-extrabold text-[#110D04]">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm font-medium text-[#382B10] leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Quick Setup & Real Bot Invite Section */}
        <section id="security" className="border-t-[1.5px] border-[#D4AF37] bg-white py-12 sm:py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <div className="text-xs font-extrabold text-[#9E7006]">{copy.setupEyebrow}</div>
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#110D04]">
                  {copy.setupHeading}
                </h2>
              </div>

              <a
                href={botInviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="royal-gold-gradient min-h-[46px] px-6 py-2.5 rounded-xl border border-[#8F6300]/70 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <DiscordMarkIcon className="w-4 h-4 shrink-0" />
                <span>{copy.addBotFull}</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {copy.steps.map((item, idx) => {
                const step = `0${idx + 1}`;
                return (
                  <div key={step} className="royal-card rounded-2xl p-6 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#B8860B] tabular-nums">
                        {step}
                      </span>
                      <CheckCircle2 className="w-5 h-5 text-[#B8860B] shrink-0" />
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-extrabold text-[#110D04]">
                      {item.title}
                    </h3>
                    <p className="text-sm font-medium text-[#382B10] leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Public Footer (Zero Admin/Owner/Dashboard Links Exposed) */}
      <footer className="border-t-[1.5px] border-[#D4AF37] bg-white py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-extrabold text-[#382B10]">
          <PublicBrandMark size={28} />
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a
              href={botInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#9E7006] transition-colors"
            >
              {copy.addBotFull}
            </a>
            <span className="text-[#D4AF37]" aria-hidden="true">·</span>
            <a
              href={COMMUNITY_SERVER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#9E7006] transition-colors"
            >
              {copy.footerSupport}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
