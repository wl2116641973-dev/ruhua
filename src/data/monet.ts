import { CatmullRomCurve3,Vector3 } from 'three';
import { MissingStrokes } from '../art/MissingStrokes';
import type { Pigment } from '../gameplay/Pigments';
import type { JourneyTelemetry, MemoryId, PaintingManifest } from '../types/manifest';

export const dewName='掬荷露';
export const dewHint='入画处前方的粉莲托着晨露。靠近它，掬一捧水光。';

export const monetPigments:readonly Pigment[]=[
  {id:'bridge',place:'桥上',name:'青瓷绿',motif:'桥栏',at:.49,color:0x66c7af,echo:'桥弯下腰，接住了水里的另一座桥。'},
  {id:'wheat',place:'东湖睡莲湾',name:'胭脂粉',motif:'睡莲',at:.51,color:0xf497b2,echo:'一瓣花，轻得像水面的一口呼吸。'},
  {id:'tower',place:'西湖柳荫',name:'鸢尾紫',motif:'柳枝',at:.44,color:0xae9aee,echo:'柳条拂过水面，紫色就散开了。'},
];

// Register in the same UV domain as the full plate, including its narrow top margin.
export function monetLosses(plate?:Uint8Array) {
  const strokes=[
    [[385,79,2],[442,59,15],[539,50,21],[660,57,20],[763,62,15],[842,75,2]],
    [[510,757,2],[608,739,28],[672,758,21],[773,738,26],[859,704,3]],
    [[202,120,2],[173,180,21],[177,241,30],[149,308,19],[154,377,2]],
  ];
  return new MissingStrokes(strokes.map(path=>new CatmullRomCurve3(path.map(([x,y,r])=>
    new Vector3(x*1152/1200,y*864/968,r)))),0,plate);
}

export const MONET:PaintingManifest={
  id:'water-lilies',title:'《睡莲与日本桥》',englishTitle:'The Japanese Footbridge',
  artist:'克劳德·莫奈',year:'1899',museum:'美国国家美术馆', dimensions:'81.3 × 101.6 cm',
  plaqueText:'克劳德·莫奈　·　1899　·　布面油画　·　美国国家美术馆藏',
  heroQuote:'我在水里，又画了一遍天空。',heroQuoteAuthor:'星夜回廊 · 吉维尼独白',
  guideSpirit:{name:'漪漪',actionLabel:'蜻蜓带路',appearanceId:'dragonfly',voiceId:'dew',
    coreColor:'#fff6cd',wingColor:'#91ece2',trailColor:'#ffc3d5'},
  monologue:[
    {title: '吉维尼，清晨',lines:[
      {text: '我在池边坐到天亮。',seconds:2.8},
      {text: '昨夜画好的那朵睡莲，',seconds:2.7},
      {text: '今天，又换了一件衣裳。',seconds:3.4},
    ]},
    {title: '两座桥',lines:[
      {text: '木匠替我造了一座桥。',seconds:2.9},
      {text: '水也替我造了一座。',seconds:2.7},
      {text: '你刚才走过的，是哪一座？',seconds:3.5},
    ]},
    {title: '落笔',lines:[
      {text: '我本想留住这一刻。',seconds:2.8},
      {text: '可你看，风一来，',seconds:2.6},
      {text: '整座花园又重新开始了。',seconds:3.8},
    ]},
  ],
  palette:{prussianBlue:'#285456',cobaltBlue:'#598284',ultramarine:'#62619a',cerulean:'#a2d6da',
    chromeYellow:'#ebd776',naplesYellow:'#fcf1bf',ochre:'#ba955c',cypressDark:'#264e43',
    warmWindow:'#efacaa',creamWhite:'#fff7eb'},
  memories:{
    letter:{prompt:'翻看南溪桥头手记',whisper: '摘下眼镜，满池的花就开到了一起。',stamp:'镜',recollection:'镜片里的花'},
    cobalt:{prompt:'拾起舟上的调色板',whisper: '这一抹蓝，趁它还湿，把天还给水吧。',stamp:'色',recollection:'舟上的蓝'},
    windmill:{prompt:'轻拨紫藤下的风铃',whisper: '风走过桥，还留了一声在玻璃里。',stamp:'铃',recollection:'藤间的铃声'},
    paper_house:{prompt:'小憩在草帽旁',whisper: '茶已经凉了，你那边的柳荫还暖着。',stamp:'茶',recollection:'柳下的茶'},
  },
  hotspots:[
    {id:'arch',title:'桥的弧线',subtitle:'青瓷绿 · 木与水',x:.57,y:.15,
      insight:'循着栏杆从左向右看。淡蓝的高光断断续续，眼睛却替它连成了一道弧。',revisitPosition:[0,0],revisitLookAt:[0,0,9]},
    {id:'willow',title:'垂柳',subtitle:'岸边 · 竖笔',x:.13,y:.34,
      insight:'长长的竖笔从桥栏之间落下来，到了水里，便被横着的短笔截断。',revisitPosition:[-9,-6],revisitLookAt:[-12,2,-10]},
    {id:'nymphea',title:'浮花',subtitle:'睡莲 · 碎色',x:.687,y:.647,
      insight:'花瓣里的白、粉与淡紫并排落在水上。退后一步，它们便在目光中相融。',revisitPosition:[5,9],revisitLookAt:[3,0,5]},
    {id:'mirror',title:'两重天空',subtitle:'倒影 · 水深',x:.36,y:.88,
      insight:'画里看不到地平线。近处深蓝与褐绿的水影，替画外的天空留出了一片空隙。',revisitPosition:[-3,14],revisitLookAt:[1,0,7]},
  ],galleryPlaceholders:[],
};

export const gardenTitles:Record<MemoryId,string>={
  letter:'圆眼镜与写生簿',cobalt:'未干的调色板',windmill:'紫藤下的玻璃风铃',paper_house:'草帽与双人茶',
};

export function gardenEcho(t:Pick<JourneyTelemetry,'discoveredMemories'|'starSkips'|'skimCount'>) {
  const found=t.discoveredMemories;
  if(found.length===4) return '茶凉了，蓝还湿着。摘下眼镜，又听见了风铃。';
  if(found.length) return '那天清晨，我记得'+found.map(id=>MONET.memories[id].recollection).join('、')+'。';
  if(t.starSkips) return '水光跳了'+t.starSkips+'次。锦鲤还在等下一颗。';
  return t.skimCount ? '你飞过的地方，水面长出了翅膀。' : '在池边，收下这一刻。';
}
