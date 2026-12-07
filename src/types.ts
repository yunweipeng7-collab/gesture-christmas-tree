export type TreeTheme = 'emerald' | 'gold' | 'pink' | 'frost';

export type LightMode = 'breathe' | 'chase' | 'audio';

export type SwipeDirection = 'left' | 'right';

export type GestureType =
  | 'none'
  | 'open'      // 张开手掌：星河绽放 / 看图时关闭照片
  | 'fist'      // 握拳：聚拢圣诞树 / 看图时关闭照片
  | 'pinch'     // 捏合：隔空抓出眼前拍立得特写
  | 'victory'   // 比耶：浪漫雪花礼花
  | 'thumbs_up'; // 点赞：隔空切换主题配色

export interface BlessingData {
  id?: string;
  sender: string;
  recipient: string;
  message: string;
  photos: string[]; // base64 DataURL (最多 8 张)
  photoCaptions?: string[]; // 每张拍立得自定义手写短句
  theme: TreeTheme;
  createdAt?: number;
}

export interface ThemePalette {
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  star: string;
  bgTop: string;
  bgBottom: string;
  foliageDark: string;
  foliageMid: string;
  foliageTip: string;
  ornamentColors: string[];
  garlandColor: string;
  lightColors: string[];
}

export const THEME_CONFIGS: Record<TreeTheme, ThemePalette> = {
  emerald: {
    name: '经典祖母绿',
    primary: '#34d399',
    secondary: '#e63946',
    accent: '#fde68a',
    star: '#ffe169',
    bgTop: '#081b18',
    bgBottom: '#020709',
    foliageDark: '#093420',
    foliageMid: '#145e36',
    foliageTip: '#2f8f54',
    ornamentColors: ['#d90429', '#f5c542', '#fff8eb', '#b5172a', '#ffd166'],
    garlandColor: '#e8be5a',
    lightColors: ['#ffe484', '#ffb347', '#fff6d6', '#ff6b6b'],
  },
  gold: {
    name: '香槟鎏金',
    primary: '#f6d379',
    secondary: '#d97736',
    accent: '#fff3d1',
    star: '#ffe694',
    bgTop: '#11101d',
    bgBottom: '#03040a',
    foliageDark: '#162920',
    foliageMid: '#3d4c2c',
    foliageTip: '#c49a3a',
    ornamentColors: ['#ffd166', '#e09f6d', '#fff8e7', '#d48c28', '#ffe9a9'],
    garlandColor: '#f7d674',
    lightColors: ['#fff2b2', '#ffcf5c', '#ffffff', '#ffaa44'],
  },
  pink: {
    name: '星黛粉梦',
    primary: '#ff85b3',
    secondary: '#c77dff',
    accent: '#ffe3ef',
    star: '#ffd6ea',
    bgTop: '#1a0c1e',
    bgBottom: '#05030a',
    foliageDark: '#3f1936',
    foliageMid: '#8f3d6c',
    foliageTip: '#ef9bc0',
    ornamentColors: ['#ff5d9e', '#ffe099', '#ffffff', '#c77dff', '#ff9ebb'],
    garlandColor: '#f8c8dc',
    lightColors: ['#ffe8f3', '#ffd166', '#ffb3d9', '#ffffff'],
  },
  frost: {
    name: '极光冰晶',
    primary: '#7dd3fc',
    secondary: '#c084fc',
    accent: '#e0f2fe',
    star: '#d6f0ff',
    bgTop: '#08182e',
    bgBottom: '#020610',
    foliageDark: '#0f2b3d',
    foliageMid: '#1f5a75',
    foliageTip: '#9dd9f3',
    ornamentColors: ['#38bdf8', '#f1f5f9', '#c084fc', '#7dd3fc', '#e2e8f0'],
    garlandColor: '#c8ecff',
    lightColors: ['#e0f7ff', '#93c5fd', '#e9d5ff', '#ffffff'],
  },
};
