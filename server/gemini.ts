import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentResponse } from '@google/genai';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

export function isGeminiConfigured(): boolean {
  return Boolean(process.env['GEMINI_API_KEY']?.trim());
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) {
    throw new Error('مفتاح GEMINI_API_KEY غير مضبوط في إعدادات الأسرار (Settings > Secrets).');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractStatusCode(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const anyErr = err as { status?: unknown; code?: unknown; message?: unknown };
  if (typeof anyErr.status === 'number') return anyErr.status;
  if (typeof anyErr.code === 'number') return anyErr.code;
  const msg = typeof anyErr.message === 'string' ? anyErr.message : '';
  if (msg.includes('"code":503') || msg.includes('UNAVAILABLE')) return 503;
  if (msg.includes('"code":429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  if (msg.includes('"code":403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('"code":400') || msg.includes('API_KEY_INVALID')) return 400;
  return null;
}

function isTransientError(err: unknown): boolean {
  const status = extractStatusCode(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    msg.includes('high demand') ||
    msg.includes('unavailable') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('network') ||
    msg.includes('fetch failed')
  );
}

function formatReadableAiError(err: unknown): Error {
  const status = extractStatusCode(err);
  const rawMsg = err instanceof Error ? err.message : '';
  if (status === 403 || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
    return new Error('مفتاح Gemini غير صالح أو غير مفعّل. يرجى مراجعة GEMINI_API_KEY في Settings > Secrets.');
  }
  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return new Error('تم تجاوز حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. انتظر قليلاً ثم أعد المحاولة.');
  }
  if (status === 503 || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('high demand')) {
    return new Error('خدمة الذكاء الاصطناعي مزدحمة مؤقتاً في هذه اللحظة. يرجى المحاولة مجدداً بعد ثوانٍ.');
  }
  if (err instanceof Error && err.message.trim().length > 0 && !err.message.trim().startsWith('{')) {
    return err;
  }
  return new Error('تعذر إتمام الطلب عبر الذكاء الاصطناعي. يرجى المحاولة مرة أخرى.');
}

export async function generateWithResilience(
  buildRequest: (model: string) => Parameters<GoogleGenAI['models']['generateContent']>[0],
): Promise<GenerateContentResponse> {
  const ai = getAiClient();
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: PRIMARY_MODEL, delayMs: 0 },
    { model: FALLBACK_MODEL, delayMs: 200 },
    { model: FALLBACK_MODEL, delayMs: 800 },
  ];

  let lastError: unknown;
  for (const step of attempts) {
    if (step.delayMs > 0) await sleep(step.delayMs);
    try {
      const req = buildRequest(step.model);
      if (step.model === PRIMARY_MODEL) {
        req.config = {
          ...(req.config || {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        };
      }
      const res = await ai.models.generateContent(req);
      if (res.text && res.text.trim().length > 0) {
        return res;
      }
      lastError = new Error('استجابة فارغة من النموذج.');
    } catch (err) {
      lastError = err;
      if (!isTransientError(err)) {
        throw formatReadableAiError(err);
      }
    }
  }

  throw formatReadableAiError(lastError);
}

function parseJsonSafe<T>(rawText: string | undefined): T {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    throw new Error('لم يُرجع الذكاء الاصطناعي بيانات صالحة.');
  }
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(stripped) as T;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('تعذر قراءة مخطط السيرفر المُنشأ. يرجى المحاولة مجدداً.');
  }
}

export interface ServerBlueprint {
  serverSummary: string;
  roles: Array<{
    name: string;
    colorHex: string;
    hoist: boolean;
    mentionable: boolean;
    isAdmin?: boolean;
    isStaff?: boolean;
  }>;
  categories: Array<{
    name: string;
    isPrivateStaff?: boolean;
    channels: Array<{
      name: string;
      type: 'text' | 'voice';
      topic: string;
      roleTag?: 'rules' | 'welcome' | 'tickets' | 'general' | 'logs' | 'announcements';
    }>;
  }>;
  rulesText: string;
  welcomeMessage: string;
  ticketTitle: string;
  ticketDescription: string;
}

export interface BlueprintGenerationOptions {
  serverLanguage?: 'ar' | 'en' | 'bilingual';
  includeEmojis?: boolean;
  scale?: 'compact' | 'standard' | 'mega';
  includeVoiceRooms?: boolean;
}

const BLUEPRINT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    serverSummary: { type: Type.STRING },
    roles: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          colorHex: { type: Type.STRING },
          hoist: { type: Type.BOOLEAN },
          mentionable: { type: Type.BOOLEAN },
          isAdmin: { type: Type.BOOLEAN },
          isStaff: { type: Type.BOOLEAN },
        },
        required: ['name', 'colorHex', 'hoist', 'mentionable'],
      },
    },
    categories: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          isPrivateStaff: { type: Type.BOOLEAN },
          channels: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                type: { type: Type.STRING },
                topic: { type: Type.STRING },
                roleTag: { type: Type.STRING },
              },
              required: ['name', 'type', 'topic'],
            },
          },
        },
        required: ['name', 'channels'],
      },
    },
    rulesText: { type: Type.STRING },
    welcomeMessage: { type: Type.STRING },
    ticketTitle: { type: Type.STRING },
    ticketDescription: { type: Type.STRING },
  },
  required: [
    'serverSummary',
    'roles',
    'categories',
    'rulesText',
    'welcomeMessage',
    'ticketTitle',
    'ticketDescription',
  ],
};

function normalizeBlueprint(raw: Partial<ServerBlueprint>): ServerBlueprint {
  const roles = Array.isArray(raw.roles)
    ? raw.roles
        .filter((r) => r && typeof r.name === 'string' && r.name.trim())
        .map((r) => ({
          name: r.name.trim().slice(0, 80),
          colorHex: /^#[0-9a-f]{6}$/i.test(r.colorHex || '') ? r.colorHex : '#D4AF37',
          hoist: Boolean(r.hoist),
          mentionable: Boolean(r.mentionable),
          isAdmin: Boolean(r.isAdmin),
          isStaff: Boolean(r.isStaff),
        }))
    : [];

  const categories = Array.isArray(raw.categories)
    ? raw.categories
        .filter((c) => c && typeof c.name === 'string' && c.name.trim())
        .map((c) => ({
          name: c.name.trim().slice(0, 80),
          isPrivateStaff: Boolean(c.isPrivateStaff),
          channels: Array.isArray(c.channels)
            ? c.channels
                .filter((ch) => ch && typeof ch.name === 'string' && ch.name.trim())
                .map((ch) => ({
                  name: ch.name.trim().slice(0, 80),
                  type: (ch.type === 'voice' ? 'voice' : 'text') as 'text' | 'voice',
                  topic: typeof ch.topic === 'string' ? ch.topic.trim().slice(0, 400) : '',
                  roleTag: ch.roleTag,
                }))
            : [],
        }))
    : [];

  return {
    serverSummary:
      typeof raw.serverSummary === 'string' && raw.serverSummary.trim()
        ? raw.serverSummary.trim()
        : 'مخطط سيرفر Discord متكامل وجاهز للتنفيذ.',
    roles,
    categories,
    rulesText:
      typeof raw.rulesText === 'string' && raw.rulesText.trim()
        ? raw.rulesText.trim()
        : '1. احترام جميع الأعضاء والإدارة.\n2. منع السبام ونشر الروابط المخالفة.\n3. الالتزام بتخصص كل قناة.',
    welcomeMessage:
      typeof raw.welcomeMessage === 'string' && raw.welcomeMessage.trim()
        ? raw.welcomeMessage.trim()
        : 'أهلاً بك {user} في {server}! أنت العضو رقم {memberCount}.',
    ticketTitle:
      typeof raw.ticketTitle === 'string' && raw.ticketTitle.trim()
        ? raw.ticketTitle.trim()
        : 'مركز الدعم والتذاكر',
    ticketDescription:
      typeof raw.ticketDescription === 'string' && raw.ticketDescription.trim()
        ? raw.ticketDescription.trim()
        : 'اضغط على الزر أدناه لفتح تذكرة خاصة والتواصل المباشر مع فريق الإدارة.',
  };
}

export async function generateServerBlueprint(
  description: string,
  templateType: string,
  options: BlueprintGenerationOptions = {},
): Promise<ServerBlueprint> {
  const serverLanguage = options.serverLanguage || 'ar';
  const includeEmojis = options.includeEmojis ?? true;
  const scale = options.scale || 'standard';
  const includeVoiceRooms = options.includeVoiceRooms ?? true;

  const langRule =
    serverLanguage === 'en'
      ? 'اكتب أسماء الرتب والتصنيفات والقنوات بالإنجليزية الاحترافية، مع شرح serverSummary بالعربية.'
      : serverLanguage === 'bilingual'
        ? 'اكتب أسماء القنوات والتصنيفات بصيغة ثنائية اللغة متناسقة (مثال: 💬・عام-general) مع الحفاظ على وضوح الأسماء.'
        : 'اكتب أسماء الرتب والتصنيفات والقنوات باللغة العربية الواضحة.';

  const scaleRule =
    scale === 'compact'
      ? 'اقترح 4 إلى 5 رتب و 3 تصنيفات خفيفة ومنظمة تحتوي القنوات الأساسية فقط.'
      : scale === 'mega'
        ? 'اقترح 8 إلى 11 رتبة متدرجة و 5 إلى 6 تصنيفات شاملة تغطي الإدارة، المعلومات، المجتمع، الترفيه، والصوتيات.'
        : 'اقترح 6 إلى 8 رتب متدرجة و 4 إلى 5 تصنيفات متوازنة.';

  const emojiRule = includeEmojis
    ? 'أضف إيموجياً واحداً معبراً قبل اسم كل تصنيف وقناة (مثال: 📜・القوانين أو 🔊・الصوت-العام).'
    : 'لا تضع أي إيموجيات في أسماء القنوات أو التصنيفات؛ اجعل الأسماء نصية نظيفة تماماً.';

  const voiceRule = includeVoiceRooms
    ? 'ضمّن تصنيفاً أو قنوات صوتية (type: "voice") مناسبة لنشاط السيرفر.'
    : 'أنشئ قنوات نصية فقط (type: "text") دون قنوات صوتية.';

  const prompt = `أنت مهندس سيرفرات ديسكورد محترف. أنشئ مخططاً كاملاً ومتوازناً لسيرفر Discord.
نوع القالب المطلوب: ${templateType}
وصف المستخدم: ${description}

المتطلبات الإلزامية:
- ${scaleRule}
- ${langRule}
- ${emojiRule}
- ${voiceRule}
- حدّد roleTag للقنوات المهمة بالقيم المناسبة فقط: "rules" للقوانين، "welcome" للترحيب، "tickets" للتذاكر، "logs" للسجلات، "announcements" للإعلانات، "general" للدردشة العامة.
- اجعل التصنيف الخاص بالإدارة والسجلات يحمل isPrivateStaff: true.
- اكتب قوانين السيرفر بأسلوب منظم ومختصر في rulesText.
- اكتب رسالة ترحيب تدعم {user} و {server} و {memberCount} في welcomeMessage.
- اكتب عنوان ووصف لوحة فتح التذاكر في ticketTitle و ticketDescription.`;

  const response = await generateWithResilience((model) => ({
    model,
    contents: prompt,
    config: {
      systemInstruction:
        'أجب دائماً بـ JSON مطابق للمخطط المحدد فقط، دون أي نص إضافي خارج JSON.',
      responseMimeType: 'application/json',
      responseSchema: BLUEPRINT_SCHEMA,
    },
  }));

  return normalizeBlueprint(parseJsonSafe<Partial<ServerBlueprint>>(response.text));
}

export async function refineServerBlueprint(
  currentBlueprint: ServerBlueprint,
  instruction: string,
): Promise<ServerBlueprint> {
  const prompt = `لديك مخطط سيرفر Discord التالي بصيغة JSON:
${JSON.stringify(currentBlueprint)}

طلب التعديل من مالك السيرفر:
"${instruction}"

قم بتطبيق التعديل المطلوب بدقة مع الحفاظ على باقي العناصر الجيدة في المخطط وتناسق الرتب والقنوات والترحيب والتذاكر، وأرجع المخطط المحدّث كاملاً بصيغة JSON مطابقة للمخطط.`;

  const response = await generateWithResilience((model) => ({
    model,
    contents: prompt,
    config: {
      systemInstruction:
        'أرجع JSON كاملاً ومحدّثاً مطابقاً للمخطط فقط، دون أي شرح خارجي.',
      responseMimeType: 'application/json',
      responseSchema: BLUEPRINT_SCHEMA,
    },
  }));

  return normalizeBlueprint(parseJsonSafe<Partial<ServerBlueprint>>(response.text));
}

export async function generateAiMessageOrRules(
  task: 'announcement' | 'rules' | 'structure' | 'assistant' | 'auto_config',
  promptText: string,
  guildContext: string,
): Promise<string> {
  const instructions: Record<string, string> = {
    announcement:
      'أنت كاتب إعلانات محترف لسيرفرات ديسكورد. اكتب رسالة إعلان عربية فاخرة وواضحة ومرتبة بصيغة Discord Markdown مع عنوان وفقرات مختصرة دون مبالغة.',
    rules:
      'أنت مستشار إدارة مجتمعات ديسكورد. صغ قائمة قوانين واضحة ومرقمة وعادلة لسيرفر ديسكورد باللغة العربية بصيغة جاهزة للنشر في قناة القوانين.',
    structure:
      'أنت مهندس هيكلة سيرفرات ديسكورد. اقترح تنظيماً عملياً للقنوات والتصنيفات والرتب والصلاحيات باللغة العربية بناءً على وصف السيرفر وحالته الحالية.',
    assistant:
      'أنت المساعد الذكي لمنصة SABROBOT لإدارة سيرفرات ديسكورد. قدّم إجابات عملية ومحددة بالعربية تساعد المشرف على إدارة السيرفر وحل المشكلات.',
    auto_config:
      'أنت خبير أتمتة سيرفرات ديسكورد. اقترح إعدادات دقيقة للترحيب والحماية والتذاكر والاقتصاد بناءً على وصف السيرفر.',
  };

  const response = await generateWithResilience((model) => ({
    model,
    contents: `معلومات السيرفر الحالية:\n${guildContext}\n\nطلب المشرف:\n${promptText}`,
    config: {
      systemInstruction: instructions[task] || instructions['assistant'],
    },
  }));

  return (response.text || '').trim();
}

export interface AutoConfigRecommendation {
  welcomeMessage: string;
  leaveMessage: string;
  ticketTitle: string;
  ticketDescription: string;
  antiRaidEnabled: boolean;
  raidThreshold: number;
  antiSpamEnabled: boolean;
  spamMaxMessages: number;
  antiLinksEnabled: boolean;
  xpPerMessage: number;
  currencyName: string;
  dailyReward: number;
  summary: string;
}

export async function generateAutoConfigPlan(
  serverDescription: string,
): Promise<AutoConfigRecommendation> {
  const response = await generateWithResilience((model) => ({
    model,
    contents: `حلل وصف هذا السيرفر واقترح إعدادات تشغيلية مثالية لأنظمة الترحيب والتذاكر والحماية والمستويات والاقتصاد:\n${serverDescription}`,
    config: {
      systemInstruction: 'أرجع JSON فقط مطابقاً للمخطط باللغة العربية.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          welcomeMessage: { type: Type.STRING },
          leaveMessage: { type: Type.STRING },
          ticketTitle: { type: Type.STRING },
          ticketDescription: { type: Type.STRING },
          antiRaidEnabled: { type: Type.BOOLEAN },
          raidThreshold: { type: Type.INTEGER },
          antiSpamEnabled: { type: Type.BOOLEAN },
          spamMaxMessages: { type: Type.INTEGER },
          antiLinksEnabled: { type: Type.BOOLEAN },
          xpPerMessage: { type: Type.INTEGER },
          currencyName: { type: Type.STRING },
          dailyReward: { type: Type.INTEGER },
          summary: { type: Type.STRING },
        },
        required: [
          'welcomeMessage',
          'leaveMessage',
          'ticketTitle',
          'ticketDescription',
          'antiRaidEnabled',
          'raidThreshold',
          'antiSpamEnabled',
          'spamMaxMessages',
          'antiLinksEnabled',
          'xpPerMessage',
          'currencyName',
          'dailyReward',
          'summary',
        ],
      },
    },
  }));

  return parseJsonSafe<AutoConfigRecommendation>(response.text);
}

export interface AiDiagnosisResult {
  rootCauseAr: string;
  rootCauseEn: string;
  severity: 'critical' | 'warning' | 'info';
  fixStepsAr: string[];
  fixStepsEn: string[];
  preventionAr: string;
  preventionEn: string;
  technicalSummary: string;
}

export async function diagnoseBotErrorWithAi(params: {
  errorMessage: string;
  errorDetails?: string;
  commandName?: string;
  moduleName?: string;
  systemContext?: Record<string, unknown>;
}): Promise<AiDiagnosisResult> {
  const contents = `حلل هذا الخطأ الفعلي المكتشف في بوت ديسكورد SABROBOT واقترح أسباب وحلول دقيقة:
الخطأ: ${params.errorMessage}
التفاصيل: ${params.errorDetails || 'لا يوجد تفاصيل إضافية'}
الأمر أو المكون المتأثر: ${params.commandName || params.moduleName || 'عام'}
سياق النظام: ${JSON.stringify(params.systemContext || {})}`;

  const response = await generateWithResilience((model) => ({
    model,
    contents,
    config: {
      systemInstruction:
        'أنت مهندس تشخيص أعطال بوتات Discord الذكي لـ SABROBOT. قم بتحليل الخطأ الحقيقي بدقة وقدم تشخيصاً باللغتين العربية والإنجليزية مع خطوات حل واضحة وملموسة بصيغة JSON.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          rootCauseAr: { type: Type.STRING },
          rootCauseEn: { type: Type.STRING },
          severity: { type: Type.STRING },
          fixStepsAr: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          fixStepsEn: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          preventionAr: { type: Type.STRING },
          preventionEn: { type: Type.STRING },
          technicalSummary: { type: Type.STRING },
        },
        required: [
          'rootCauseAr',
          'rootCauseEn',
          'severity',
          'fixStepsAr',
          'fixStepsEn',
          'preventionAr',
          'preventionEn',
          'technicalSummary',
        ],
      },
    },
  }));

  return parseJsonSafe<AiDiagnosisResult>(response.text);
}
