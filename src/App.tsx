import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Gift,
  Heart,
  Music,
  Palette,
  QrCode,
  Sparkles,
  Square,
  Video,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { ChristmasTreeCanvas } from './components/ChristmasTreeCanvas';
import { HandGestureController } from './components/HandGestureController';
import { BlessingModal } from './components/BlessingModal';
import { ShareQRModal } from './components/ShareQRModal';
import {
  THEME_CONFIGS,
  type BlessingData,
  type GestureType,
  type LightMode,
  type SwipeDirection,
  type TreeTheme,
} from './types';
import { audioEngine } from './utils/audio';
import { loadBlessingFromUrl, saveBlessingAndGetShareUrl } from './utils/api';

const DEFAULT_BLESSING: BlessingData = {
  sender: '星愿使者',
  recipient: '亲爱的你',
  message: '愿漫天星尘与暖冬微光，照亮你新一年的每一次奔赴，圣诞快乐！',
  photos: [],
  photoCaptions: [],
  theme: 'emerald',
};

const LIGHT_MODE_META: Record<LightMode, { label: string; next: LightMode }> = {
  breathe: { label: '暖金呼吸', next: 'chase' },
  chase: { label: '螺旋追光', next: 'audio' },
  audio: { label: '音画律动', next: 'breathe' },
};

const THEME_ORDER: TreeTheme[] = ['emerald', 'gold', 'pink', 'frost'];

export const App: React.FC = () => {
  const [blessing, setBlessing] = useState<BlessingData>(DEFAULT_BLESSING);
  const [lightMode, setLightMode] = useState<LightMode>('breathe');
  const [gestureEnabled, setGestureEnabled] = useState(false);
  const [gesture, setGesture] = useState<GestureType>('none');
  const [handPos, setHandPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [twoHandZoom, setTwoHandZoom] = useState<number | null>(null);
  const [manualBloom, setManualBloom] = useState(false);
  const [celebrateSignal, setCelebrateSignal] = useState(0);
  const [musicOn, setMusicOn] = useState(false);
  const [immersive, setImmersive] = useState(false);

  const [showBlessingModal, setShowBlessingModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [treeSnapshot, setTreeSnapshot] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // 3D 拍立得隔空飞出特写索引（null = 全部挂在树上）
  const [activePhotoIndex, setActivePhotoIndex] = useState<number | null>(null);
  const activePhotoIndexRef = useRef<number | null>(null);
  activePhotoIndexRef.current = activePhotoIndex;

  // 视频录制状态
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const prevImmersiveBeforeRecRef = useRef(false);

  // 轻提示 Toast
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2500);
  }, []);

  const prevGestureRef = useRef<GestureType>('none');
  const photoOpenedAtRef = useRef(0);
  const photoClosedAtRef = useRef(0);
  const lastThemeGestureAtRef = useRef(0);

  const getFrontPhotoIndexRef = useRef<(() => number) | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);

  // 初始化从 URL (?id= 或 #d=) 读取好友分享的祝福与照片
  useEffect(() => {
    loadBlessingFromUrl().then((loaded) => {
      if (loaded) {
        setBlessing(loaded);
      }
    });
  }, []);

  // ESC 键关闭 3D 飞出看图
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activePhotoIndexRef.current !== null) {
        setActivePhotoIndex(null);
        audioEngine.playSparkle('close');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 打开/关闭 3D 照片统一方法
  const openPhotoAt = useCallback((idx: number, fromGesture = false) => {
    photoOpenedAtRef.current = Date.now();
    setActivePhotoIndex(idx);
    audioEngine.playSparkle('flip');
    if (fromGesture) {
      showToast('🤏 拍立得已飞出 · 👋挥手切图 · ✊握拳或🖐️张手关闭');
    }
  }, [showToast]);

  const closeActivePhoto = useCallback((fromGesture = false) => {
    photoClosedAtRef.current = Date.now();
    setActivePhotoIndex(null);
    audioEngine.playSparkle('close');
    if (fromGesture) {
      showToast('✨ 拍立得已优雅飞回圣诞树');
    }
  }, [showToast]);

  // 隔空左右挥手切换 3D 拍立得照片
  const handleSwipe = useCallback(
    (dir: SwipeDirection) => {
      const total = blessing.photos.length;
      if (total <= 1 || activePhotoIndexRef.current === null) return;
      const step = dir === 'left' ? 1 : -1;
      const nextIdx = (activePhotoIndexRef.current + step + total) % total;
      photoOpenedAtRef.current = Date.now(); // 切图后顺延一点保护期防误关
      setActivePhotoIndex(nextIdx);
      audioEngine.playSparkle('flip');
    },
    [blessing.photos.length]
  );

  // 全手势状态机（看图态优先关图，非看图态控制聚散/礼花/换肤/抓图）
  const handleGestureChange = useCallback(
    (nextGesture: GestureType, hx: number, hy: number, zoomSpread: number | null) => {
      setGesture(nextGesture);
      setHandPos({ x: hx, y: hy });
      setTwoHandZoom(zoomSpread);

      if (nextGesture === prevGestureRef.current) return;
      prevGestureRef.current = nextGesture;
      if (nextGesture === 'none') return;

      const now = Date.now();

      // 【状态一：正在 3D 看图】—— 握拳或张开手掌即可关闭（带 650ms 刚打开保护期防误触）
      if (activePhotoIndexRef.current !== null) {
        if (now - photoOpenedAtRef.current < 650) return;
        if (nextGesture === 'fist' || nextGesture === 'open') {
          closeActivePhoto(true);
        }
        return;
      }

      // 刚关图后的 650ms 内屏蔽 open/fist，防止关图动作顺手把树炸开或收起
      const inPostCloseCooldown = now - photoClosedAtRef.current < 650;

      if (nextGesture === 'open' && !inPostCloseCooldown) {
        setManualBloom(true);
        audioEngine.playSparkle('bloom');
      } else if (nextGesture === 'fist' && !inPostCloseCooldown) {
        setManualBloom(false);
        audioEngine.playSparkle('gather');
      } else if (nextGesture === 'victory') {
        setCelebrateSignal((c) => c + 1);
        audioEngine.playSparkle('celebrate');
      } else if (nextGesture === 'thumbs_up' && now - lastThemeGestureAtRef.current > 1100) {
        lastThemeGestureAtRef.current = now;
        setBlessing((prev) => {
          const nextTheme = THEME_ORDER[(THEME_ORDER.indexOf(prev.theme) + 1) % THEME_ORDER.length];
          showToast(`👍 已切换主题：${THEME_CONFIGS[nextTheme].name}`);
          return { ...prev, theme: nextTheme };
        });
        audioEngine.playSparkle('theme');
      } else if (nextGesture === 'pinch') {
        if (blessing.photos.length > 0) {
          const frontIdx = getFrontPhotoIndexRef.current ? getFrontPhotoIndexRef.current() : 0;
          openPhotoAt(frontIdx, true);
        } else {
          showToast('💡 先点右下角「写祝福/传照片」挂上照片，即可捏合隔空看图');
        }
      }
    },
    [blessing.photos.length, closeActivePhoto, openPhotoAt, showToast]
  );

  const toggleMusic = () => {
    const playing = audioEngine.toggleMusic();
    setMusicOn(playing);
  };

  const handleThemeCycle = () => {
    setBlessing((prev) => {
      const next = THEME_ORDER[(THEME_ORDER.indexOf(prev.theme) + 1) % THEME_ORDER.length];
      showToast(`已切换主题：${THEME_CONFIGS[next].name}`);
      return { ...prev, theme: next };
    });
    audioEngine.playSparkle('theme');
  };

  const handleLightModeCycle = () => {
    const next = LIGHT_MODE_META[lightMode].next;
    setLightMode(next);
    showToast(`✨ 灯串模式：${LIGHT_MODE_META[next].label}`);
  };

  const captureTreeSnapshot = () => {
    try {
      const canvas = canvasElRef.current;
      if (canvas) {
        return canvas.toDataURL('image/jpeg', 0.9);
      }
    } catch {
      // ignore
    }
    return '';
  };

  const handleSaveAndShare = async (data: BlessingData) => {
    setSaving(true);
    try {
      setBlessing(data);
      setActivePhotoIndex(null);
      const res = await saveBlessingAndGetShareUrl(data);
      setTreeSnapshot(captureTreeSnapshot());
      setShareUrl(res.shareUrl);
      setShowBlessingModal(false);
      setShowShareModal(true);
      setCelebrateSignal((c) => c + 1);
      audioEngine.playSparkle('celebrate');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickShare = async () => {
    setSaving(true);
    try {
      setTreeSnapshot(captureTreeSnapshot());
      const res = await saveBlessingAndGetShareUrl(blessing);
      setShareUrl(res.shareUrl);
      setShowShareModal(true);
    } finally {
      setSaving(false);
    }
  };

  // 一键录制 10 秒带八音盒配乐的高清 3D 圣诞树视频
  const stopVideoRecording = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
    setRecordSec(0);
    setImmersive(prevImmersiveBeforeRecRef.current);
  }, []);

  const toggleVideoRecording = () => {
    if (recording) {
      stopVideoRecording();
      return;
    }

    const canvas = canvasElRef.current;
    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      showToast('当前浏览器暂不支持画布视频录制，请使用 Chrome / Edge 体验');
      return;
    }

    try {
      const videoStream = canvas.captureStream(30);
      const audioStream = audioEngine.getAudioStream();
      const tracks = [
        ...videoStream.getVideoTracks(),
        ...(audioStream ? audioStream.getAudioTracks() : []),
      ];
      const combined = new MediaStream(tracks);

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';

      const recorder = mimeType
        ? new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 4_500_000 })
        : new MediaRecorder(combined);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `星愿圣诞树-${blessing.recipient}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast('🎥 圣诞树视频已保存下载！');
      };

      // 录制时自动开启八音盒并进入纯净画面，效果最佳
      if (!audioEngine.getIsPlaying()) {
        audioEngine.startMusic();
        setMusicOn(true);
      }
      prevImmersiveBeforeRecRef.current = immersive;
      setImmersive(true);

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      setRecording(true);
      setRecordSec(0);
      showToast('🔴 正在录制 10 秒高清视频（可随时点击上方按钮提前完成）');

      let sec = 0;
      recordTimerRef.current = window.setInterval(() => {
        sec += 1;
        setRecordSec(sec);
        if (sec >= 10) {
          stopVideoRecording();
        }
      }, 1000);
    } catch {
      showToast('启动录制失败，请重试');
    }
  };

  const themeCfg = THEME_CONFIGS[blessing.theme];
  const isBloomed = manualBloom;
  const activeCaption =
    activePhotoIndex !== null
      ? blessing.photoCaptions?.[activePhotoIndex]?.trim() || `${blessing.recipient} · 圣诞回忆`
      : '';

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: `radial-gradient(circle at 50% 35%, ${themeCfg.bgTop} 0%, ${themeCfg.bgBottom} 100%)`,
        transition: 'background 0.8s ease',
      }}
    >
      {/* 3D 奢华立体圣诞树画布 */}
      <ChristmasTreeCanvas
        theme={blessing.theme}
        lightMode={lightMode}
        gesture={gesture}
        bloomed={manualBloom}
        handX={handPos.x}
        handY={handPos.y}
        twoHandZoom={twoHandZoom}
        celebrateSignal={celebrateSignal}
        photos={blessing.photos}
        photoCaptions={blessing.photoCaptions}
        activePhotoIndex={activePhotoIndex}
        onSelectPhotoIndex={(idx) => {
          if (idx === null) closeActivePhoto(false);
          else openPhotoAt(idx, false);
        }}
        getFrontPhotoIndexRef={getFrontPhotoIndexRef}
        canvasElRef={canvasElRef}
      />

      {/* 顶部轻提示 Toast */}
      {toast && (
        <div
          className="glass-panel"
          style={{
            position: 'fixed',
            top: 18,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 70,
            padding: '8px 18px',
            borderRadius: 999,
            fontSize: 12.5,
            color: '#fff8eb',
            borderColor: `${themeCfg.primary}88`,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {toast}
        </div>
      )}

      {/* 录制状态悬浮停止条 */}
      {recording && (
        <button
          type="button"
          onClick={stopVideoRecording}
          style={{
            position: 'fixed',
            top: 18,
            right: 18,
            zIndex: 75,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 14px',
            borderRadius: 999,
            border: '1px solid rgba(248, 113, 113, 0.7)',
            background: 'rgba(127, 29, 29, 0.85)',
            color: '#fff',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
            backdropFilter: 'blur(10px)',
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: '#ef4444',
              boxShadow: '0 0 10px #ef4444',
            }}
          />
          <span>REC 00:{String(recordSec).padStart(2, '0')} / 00:10</span>
          <Square size={12} fill="#fff" />
        </button>
      )}

      {/* 顶部导航栏 */}
      <header
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 20,
          padding: '14px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          pointerEvents: 'none',
        }}
      >
        <div style={{ pointerEvents: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className="font-display"
              style={{
                fontSize: 18,
                fontWeight: 700,
                letterSpacing: 1.4,
                color: themeCfg.primary,
                textShadow: `0 0 18px ${themeCfg.primary}66`,
              }}
            >
              NOËL STAR
            </span>
            <span
              style={{
                fontSize: 11,
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.08)',
                color: 'rgba(248,245,238,0.75)',
              }}
            >
              {themeCfg.name}
            </span>
          </div>

          {!recording && (
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`ghost-btn ${musicOn ? 'active' : ''}`}
                onClick={toggleMusic}
                style={topPillStyle}
              >
                {musicOn ? <Music size={14} /> : <VolumeX size={14} />}
                <span>{musicOn ? '八音盒' : '静音'}</span>
              </button>

              <button type="button" className="ghost-btn" onClick={handleThemeCycle} style={topPillStyle}>
                <Palette size={14} />
                <span>换色</span>
              </button>

              {!immersive && (
                <>
                  <button
                    type="button"
                    className={`ghost-btn ${lightMode !== 'breathe' ? 'active' : ''}`}
                    onClick={handleLightModeCycle}
                    style={topPillStyle}
                  >
                    <Wand2 size={14} />
                    <span>{LIGHT_MODE_META[lightMode].label}</span>
                  </button>

                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={toggleVideoRecording}
                    style={topPillStyle}
                  >
                    <Video size={14} />
                    <span>录视频</span>
                  </button>
                </>
              )}

              <button
                type="button"
                className={`ghost-btn ${immersive ? 'active' : ''}`}
                onClick={() => setImmersive((v) => !v)}
                style={topPillStyle}
              >
                {immersive ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{immersive ? '显示面板' : '纯享'}</span>
              </button>
            </div>
          )}
        </div>

        {!immersive && (
          <div style={{ pointerEvents: 'auto' }}>
            <HandGestureController
              enabled={gestureEnabled}
              onToggle={setGestureEnabled}
              onGestureChange={handleGestureChange}
              onSwipe={handleSwipe}
            />
          </div>
        )}
      </header>

      {/* 3D 拍立得飞出看图时的极简底部控制胶囊（不遮挡正中央飞出的 3D 照片！） */}
      {activePhotoIndex !== null && (
        <div
          className="glass-panel"
          style={{
            position: 'fixed',
            bottom: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 45,
            borderRadius: 20,
            padding: '10px 16px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
            maxWidth: '92vw',
            borderColor: `${themeCfg.primary}66`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {blessing.photos.length > 1 && (
              <button
                type="button"
                className="ghost-btn"
                onClick={() =>
                  openPhotoAt((activePhotoIndex - 1 + blessing.photos.length) % blessing.photos.length)
                }
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 999,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <ChevronLeft size={16} />
              </button>
            )}

            <div style={{ textAlign: 'center', minWidth: 140 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#fff8eb' }}>{activeCaption}</div>
              <div style={{ fontSize: 11, color: 'rgba(248,245,238,0.65)', marginTop: 2 }}>
                第 {activePhotoIndex + 1} / {blessing.photos.length} 张
              </div>
            </div>

            {blessing.photos.length > 1 && (
              <button
                type="button"
                className="ghost-btn"
                onClick={() => openPhotoAt((activePhotoIndex + 1) % blessing.photos.length)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 999,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <ChevronRight size={16} />
              </button>
            )}

            <button
              type="button"
              className="gold-btn"
              onClick={() => closeActivePhoto(false)}
              style={{
                padding: '7px 12px',
                borderRadius: 999,
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
              }}
            >
              <X size={13} />
              <span>放回树上</span>
            </button>
          </div>

          <div style={{ fontSize: 11, color: 'rgba(248,245,238,0.68)' }}>
            {gestureEnabled
              ? '👋 左右挥手切图 · ✊ 握拳或 🖐️ 张手关闭 · 点击空白处也可返回'
              : '点击空白处或按 ESC 即可让拍立得飞回圣诞树'}
          </div>
        </div>
      )}

      {/* 悬浮祝福卡片 */}
      {!immersive && activePhotoIndex === null && (
        <div
          className="glass-panel animate-float"
          style={{
            position: 'absolute',
            left: 16,
            bottom: 92,
            zIndex: 15,
            maxWidth: 336,
            width: 'calc(100% - 32px)',
            borderRadius: 18,
            padding: '14px 16px',
            borderColor: isBloomed ? themeCfg.primary : 'rgba(245, 208, 118, 0.2)',
            transition: 'transform 0.4s ease, border-color 0.4s ease',
            transform: isBloomed ? 'scale(1.03)' : 'scale(1)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 6,
            }}
          >
            <span style={{ fontSize: 12.5, fontWeight: 700, color: themeCfg.primary }}>
              To: {blessing.recipient}
            </span>
            <Heart size={13} color={themeCfg.primary} fill={themeCfg.primary} />
          </div>
          <p
            style={{
              fontSize: 13.5,
              lineHeight: 1.6,
              color: 'rgba(248, 245, 238, 0.92)',
              marginBottom: 8,
            }}
          >
            “{blessing.message}”
          </p>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span style={{ fontSize: 11.5, color: 'rgba(248, 245, 238, 0.6)' }}>
              —— {blessing.sender}
            </span>
            {blessing.photos.length > 0 && (
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {blessing.photos.map((p, idx) => (
                  <img
                    key={idx}
                    src={p}
                    alt="memory"
                    onClick={() => openPhotoAt(idx)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 6,
                      objectFit: 'cover',
                      border: '1px solid rgba(255,255,255,0.45)',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 底部操作栏 */}
      {!immersive && activePhotoIndex === null && (
        <footer
          style={{
            position: 'absolute',
            bottom: 16,
            left: 16,
            right: 16,
            zIndex: 20,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`ghost-btn ${isBloomed ? 'active' : ''}`}
              onClick={() => {
                const next = !manualBloom;
                setManualBloom(next);
                audioEngine.playSparkle(next ? 'bloom' : 'gather');
              }}
              style={{
                padding: '10px 13px',
                borderRadius: 999,
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
              }}
            >
              <Sparkles size={14} />
              <span>{isBloomed ? '聚拢成树' : '星河绽放'}</span>
            </button>

            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                setCelebrateSignal((c) => c + 1);
                audioEngine.playSparkle('celebrate');
              }}
              style={{
                padding: '10px 13px',
                borderRadius: 999,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              🎆 礼花
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            <button
              type="button"
              className="gold-btn"
              onClick={() => setShowBlessingModal(true)}
              style={{
                padding: '10px 15px',
                borderRadius: 999,
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Gift size={15} />
              <span>写祝福/传照片</span>
            </button>

            <button
              type="button"
              className="ghost-btn"
              onClick={handleQuickShare}
              disabled={saving}
              style={{
                padding: '10px 14px',
                borderRadius: 999,
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
                borderColor: 'rgba(245, 208, 118, 0.5)',
                color: '#f5d076',
              }}
            >
              <QrCode size={15} />
              <span>分享/海报</span>
            </button>
          </div>
        </footer>
      )}

      {/* 手势说明小浮标（仅开启手势后显示） */}
      {gestureEnabled && !immersive && activePhotoIndex === null && (
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            top: 86,
            left: 16,
            zIndex: 15,
            padding: '7px 12px',
            borderRadius: 12,
            fontSize: 11,
            color: 'rgba(248,245,238,0.82)',
            lineHeight: 1.55,
            pointerEvents: 'none',
          }}
        >
          🖐️张手：星河绽放 · ✊握拳：聚拢 · 👍点赞：换主题
          <br />
          🤏捏合：3D抓图（👋挥手切图 / ✊🖐️关图） · ✌️比耶：礼花 · 🙌双手：缩放
        </div>
      )}

      {/* 写祝福与传照片弹窗 */}
      {showBlessingModal && (
        <BlessingModal
          initialData={blessing}
          onClose={() => setShowBlessingModal(false)}
          onSaveAndShare={handleSaveAndShare}
          saving={saving}
        />
      )}

      {/* 分享二维码与实景海报弹窗 */}
      {showShareModal && shareUrl && (
        <ShareQRModal
          shareUrl={shareUrl}
          blessing={blessing}
          treeSnapshot={treeSnapshot}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  );
};

const topPillStyle: React.CSSProperties = {
  padding: '7px 11px',
  borderRadius: 999,
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  fontSize: 12,
  cursor: 'pointer',
};

export default App;
