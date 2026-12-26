import type { JourneyTelemetry, PaintingManifest } from '../types/manifest';

export const STARRY_NIGHT_MANIFEST: PaintingManifest = {
  id: 'starry-night',
  guideSpirit: {
    name: '曦微', actionLabel: '星灵带路', appearanceId: 'morning-star',
    coreColor: '#FFF1B8', wingColor: '#72ADFF', trailColor: '#F6CD68', voiceId: 'starry-piano',
  },
  title: '《星月夜》',
  englishTitle: 'The Starry Night',
  artist: '文森特·梵高',
  year: '1889 年 6 月',
  dimensions: '73.7 × 92.1 cm',
  museum: '纽约现代艺术博物馆 MoMA',
  plaqueText:
    '《星月夜》The Starry Night · 文森特·梵高 · 1889 年 6 月 · 73.7 × 92.1 cm · 现藏于纽约现代艺术博物馆 MoMA',
  heroQuote: '我梦想着绘画，我画着我的梦想。',
  heroQuoteAuthor: '文森特·梵高',
  monologue: [
    { title: '梦', lines: [
      { text: '我梦想着绘画，', seconds: 2.1 },
      { text: '我画着我的梦想。', seconds: 2.3 },
      { text: '—— 文森特·梵高', seconds: 2.1 },
    ] },
    { title: '给提奥的信', lines: [
      { text: '亲爱的提奥，', seconds: 1.9 },
      { text: '今天清晨，离日出还很久，', seconds: 2.3 },
      { text: '我从窗口望向乡野。', seconds: 2.2 },
      { text: '天空中，只有一颗晨星，', seconds: 2.2 },
      { text: '看起来格外地大……', seconds: 2.8, cue: 'star' },
    ] },
    { title: '窗外', lines: [
      { text: '1889 年的夏天，圣雷米。', seconds: 2.4 },
      { text: '他曾隔着病房的铁窗，', seconds: 2.2 },
      { text: '一遍遍望向这片天空。', seconds: 2.3 },
      { text: '可是……', seconds: 1.9 },
      { text: '从那扇窗望出去，', seconds: 2.1 },
      { text: '看不见你刚刚走过的村庄。', seconds: 4.2, cue: 'village' },
    ] },
    { title: '故乡', lines: [
      { text: '那座尖顶教堂，', seconds: 2, cue: 'spire' },
      { text: '依稀有着荷兰故乡的模样。', seconds: 2.5 },
      { text: '他把眼前的星夜，', seconds: 2 },
      { text: '和记忆里的灯火，', seconds: 2, cue: 'home' },
      { text: '一起画进了这片蓝色。', seconds: 2.4 },
      { text: '而你，替他点亮了归途。', seconds: 4 },
    ] },
  ],
  memories: {
    letter: { prompt: '读这封信', whisper: '离日出还很久。那颗晨星，却已经醒了。',
      stamp: '晨星', recollection: '信纸上的晨星' },
    cobalt: { prompt: '端详旧陶彩盏', whisper: '窗子只有这么宽。天空却没有边界。',
      stamp: '铁窗', recollection: '铁窗间的一抹蓝' },
    windmill: { prompt: '转动小风车', whisper: '很远很远的北方，风也曾这样吹过。',
      stamp: '风车', recollection: '木叶间的北风' },
    paper_house: { prompt: '打开纸屋', whisper: '如果把思念画下来，是不是就能回家了？',
      stamp: '纸屋', recollection: '纸屋里的一盏灯' },
  },
  palette: {
    prussianBlue: '#0d1b3e',
    cobaltBlue: '#1f4b99',
    ultramarine: '#2957b8',
    cerulean: '#5386c6',
    chromeYellow: '#f2c138',
    naplesYellow: '#f6df8c',
    ochre: '#c98a2e',
    cypressDark: '#16241d',
    warmWindow: '#ffcf6b',
    creamWhite: '#f4eedc',
  },
  hotspots: [
    {
      id: 'morning_star',
      title: '晨星 · 金星',
      subtitle: '破晓前最亮的凝望',
      x: 413 / 1152,
      y: 453 / 864,
      insight:
        '1889年6月黎明前，金星正处最亮周期。柏树右侧这颗格外硕大的星，正是梵高在给提奥信中反复提起的晨星。',
      revisitPosition: [0, 43],
      revisitLookAt: [-12, 18, -17],
    },
    {
      id: 'vortex',
      title: '星云双漩涡',
      subtitle: '如湍流般律动的夜风',
      x: 0.52,
      y: 0.37,
      insight:
        '研究发现，梵高笔下翻涌的星云漩涡竟与真实流体湍流的数学规律惊人吻合，他凭直觉画出了无形之风的形状。',
      revisitPosition: [0, 52],
      revisitLookAt: [1, 24, -18],
    },
    {
      id: 'cypress',
      title: '火焰柏树',
      subtitle: '连接大地与星海的暗焰',
      x: 0.17,
      y: 0.62,
      insight:
        '在普罗旺斯，柏树象征哀思与永恒。梵高将它画成黑色火焰般直刺苍穹，成为连接人间尘土与辽阔星夜的桥梁。',
      revisitPosition: [-4, 40],
      revisitLookAt: [-12, 15, 29],
    },
    {
      id: 'village',
      title: '记忆中的村庄与尖塔',
      subtitle: '圣雷米窗外不存在的故乡',
      x: 0.57,
      y: 0.78,
      insight:
        '疗养院病房其实看不见这座村庄。梵高把荷兰故乡的尖顶教堂与普罗旺斯农舍融为一体，在异乡为自己筑起归处。',
      revisitPosition: [1, 11],
      revisitLookAt: [4, 9, -22],
    },
  ],
  galleryPlaceholders: Array.from({ length: 2 }, (_, i) => ({
    id: `future-${i + 1}`,
    title: '未定画卷 · 敬请期待',
    subtitle: 'FUTURE EXHIBITION',
  })),
};

export function nightEcho(t:JourneyTelemetry) {
  if(t.catCaughtStar) return '小猫抬起爪子的时候，晨星在它怀里停了一下。';
  if(t.starSkips) return `一颗星在水上跳了 ${t.starSkips} 次，溪流替你记住了曲子。`;
  if(t.starBell) return '你把星星抛给铜钟，钟声惊起了一群鸟。';
  if(t.starMeadow) return '星星落进田野，一圈金色的浪从脚边散开。';
  if(t.skimCount) return `披风掠过低处 ${t.skimCount} 次，每一次都借来一阵风。`;
  if(t.skyNotes) return '你轻叩星辰，夜空把旋律还给了你。';
  if(t.lampChains) return '你把一颗晨星借给了街灯，灯火一路传到远处。';
  if(t.starThrows) return '你把晨星送出去，它又沿着一道金弧回来了。';
  if(t.discoveredMemories.length) return memoryLines(STARRY_NIGHT_MANIFEST,t)[0];
  return '这一次，脚步停了，身后的花也没有合上。山脚下，家家都点起了灯。';
}

export function memoryLines(manifest: PaintingManifest, journey: JourneyTelemetry): string[] {
  const images = journey.discoveredMemories.map(id => manifest.memories[id].recollection);
  if (!images.length) return ['这一夜，你把自己的足迹留在了星光里。'];
  const last = images.pop();
  const lines = [`你记得${images.length ? images.join('、') + '，还有' : ''}${last}。`];
  if (images.length === 3) lines.push('你沿着一封信、一抹蓝、一阵风和一盏灯，走进了他未曾忘记的故乡。');
  return lines;
}

const CHINESE_SMALL_NUMS = [
  '零',
  '一',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
  '十',
];

function formatPoeticCount(n: number): string {
  const safe = Math.max(0, Math.round(n));
  if (safe <= 10) return CHINESE_SMALL_NUMS[safe];
  if (safe < 20) return `十${CHINESE_SMALL_NUMS[safe - 10]}`;
  return String(safe);
}

/**
 * Generates 3-5 poetic sentences reflecting the player's actual journey telemetry.
 */
export function formatJourneySummary(telemetry: JourneyTelemetry): string[] {
  const lines: string[] = [];

  // 1. Village windows memory
  const lit = Math.max(0, Math.round(telemetry.windowsLitCount));
  const total = Math.max(0, Math.round(telemetry.totalWindows));
  if (lit > 0 && total > 0 && lit >= total) {
    lines.push(
      `你走过圣雷米的每一条静巷，替沉睡的村落点亮了全部${formatPoeticCount(lit)}扇暖黄的窗。`
    );
  } else if (lit > 0) {
    lines.push(
      `你路过安静的民居，轻轻点亮了${formatPoeticCount(lit)}扇透着暖光的窗，仿佛听见了人间的呼吸。`
    );
  } else {
    lines.push('你悄然穿过沉睡的圣雷米村巷，没有惊扰屋檐下任何一场好梦。');
  }

  if(telemetry.starThrows || telemetry.skimCount || telemetry.skyNotes)
    lines.push(nightEcho(telemetry));

  // 2. Bell tower / weathervane / gliding memory
  const bellSeconds = Math.max(0, telemetry.bellTowerTimeSeconds);
  const glidedMeters = Math.max(0, Math.round(telemetry.glidedDistance));
  if (telemetry.weathervaneRestored && bellSeconds >= 12) {
    lines.push(
      '你在钟楼附近停留了很久，直到停滞的风向标重新转动，残缺的钟声终于等来回响。'
    );
  } else if (telemetry.weathervaneRestored && glidedMeters >= 15) {
    lines.push(
      `你在钟楼拨转风向标。此后，你乘着苏醒的夜风滑翔了约 ${glidedMeters} 米。`
    );
  } else if (telemetry.weathervaneRestored) {
    lines.push('你登上钟楼拨转了被颜料缠住的风向标，让停滞的夜风重新吹过山坡花田。');
  } else if (glidedMeters >= 15) {
    lines.push(`你借着夜风展开披风，在星光与屋檐之间轻盈滑翔了 ${glidedMeters} 米。`);
  }

  // 3. Intimate micro-interactions (cat, asylum shadow, roof stardust, well, cypress)
  if (telemetry.catPets) {
    lines.push('你蹲下来摸了摸小猫。它把额头抵在你掌心，呼噜声里藏着一声小小的铃响。');
  } else if (telemetry.catFollowed) {
    lines.push('一只打盹的小猫从村口醒来，轻轻摇着尾巴，陪你走过了一段安静的小巷。');
  }

  if (telemetry.asylumShadowDiscovered) {
    lines.push('你在地上那道疗养院铁窗栏杆影前驻足，听见了来自 1889 年夏夜的微弱低语。');
  } else if (telemetry.roofStardustTriggered) {
    lines.push('你曾跃上青灰色的屋顶，在瓦片之间惊起几颗沉睡的金色星尘。');
  } else if (telemetry.wellRestored) {
    lines.push('你在村庄石井边轻拨水面，替这片停滞的夜空聚拢了第一缕坠落的星辉。');
  }

  if (lines.length < 3 && (telemetry.cypressTouched || telemetry.cypressRestored)) {
    lines.push('你轻触山坡上如暗绿火焰般升腾的柏树，顺着枝梢把星光一路送向苍穹。');
  }

  if (lines.length < 3 && telemetry.scrollOpenedCount > 0) {
    lines.push(
      `你曾${formatPoeticCount(telemetry.scrollOpenedCount)}次打开原画，寻找村里的星光。`
    );
  }

  // Reserve room for the final restoration closing line (keep total 3-5 sentences)
  const trimmedBody = lines.slice(0, 4);

  const places={bridge:'西溪浅滩',wheat:'东坡麦田',tower:'村后花径'};
  if(telemetry.paintingRestored) {
    const order=telemetry.pigments.map(id=>places[id]).join('、');
    trimmedBody.push(`你从${order}带回三种颜色，在画廊里补全了这片星夜。`);
  }

  // Guarantee minimum 3 lines
  if (trimmedBody.length < 3) {
    trimmedBody.splice(
      1,
      0,
      '在星辰与鸢尾花之间，你用脚步丈量了画家记忆里那座不存在却无比真实的故乡。'
    );
  }

  return trimmedBody.slice(0, 5);
}
