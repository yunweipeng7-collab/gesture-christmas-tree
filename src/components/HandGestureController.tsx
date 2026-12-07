import React, { useEffect, useRef, useState } from 'react';
import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { Camera, CameraOff, RefreshCw } from 'lucide-react';
import type { GestureType, SwipeDirection } from '../types';

interface HandGestureControllerProps {
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  onGestureChange: (gesture: GestureType, handX: number, handY: number, twoHandZoom: number | null) => void;
  onSwipe?: (dir: SwipeDirection) => void;
}

const GESTURE_LABELS: Record<GestureType, string> = {
  none: '等待手势…',
  open: '🖐️ 张手',
  fist: '✊ 握拳',
  pinch: '🤏 捏合看图',
  victory: '✌️ 礼花飘雪',
  thumbs_up: '👍 点赞换色',
};

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

function distance2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function classifyGesture(landmarks: NormalizedLandmark[]): GestureType {
  const wrist = landmarks[0];

  const isFingerExtended = (tipIdx: number, pipIdx: number) =>
    distance2D(landmarks[tipIdx], wrist) > distance2D(landmarks[pipIdx], wrist) * 1.13;

  const indexOpen = isFingerExtended(8, 6);
  const middleOpen = isFingerExtended(12, 10);
  const ringOpen = isFingerExtended(16, 14);
  const pinkyOpen = isFingerExtended(20, 18);

  // 1. 捏合手势优先判断（大拇指与食指指尖相触，其余手指自然舒展）
  const pinchDist = distance2D(landmarks[4], landmarks[8]);
  if (pinchDist < 0.056 && (middleOpen || ringOpen)) {
    return 'pinch';
  }

  // 2. 比耶（食指+中指伸直，无名指+小指弯曲）
  if (indexOpen && middleOpen && !ringOpen && !pinkyOpen) {
    return 'victory';
  }

  const extendedCount = [indexOpen, middleOpen, ringOpen, pinkyOpen].filter(Boolean).length;

  // 3. 点赞（四指握拢，大拇指明显向上竖起且远离食指关节）
  const thumbUp =
    landmarks[4].y < landmarks[3].y - 0.022 &&
    landmarks[4].y < landmarks[2].y - 0.045 &&
    landmarks[4].y < landmarks[5].y - 0.025 &&
    distance2D(landmarks[4], landmarks[6]) > 0.085;
  if (extendedCount === 0 && thumbUp) {
    return 'thumbs_up';
  }

  // 4. 张开五指 / 握拳
  if (extendedCount >= 4) return 'open';
  if (extendedCount <= 1) return 'fist';

  return 'none';
}

export const HandGestureController: React.FC<HandGestureControllerProps> = ({
  enabled,
  onToggle,
  onGestureChange,
  onSwipe,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [currentGesture, setCurrentGesture] = useState<GestureType>('none');
  const [statusBadge, setStatusBadge] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');

  const onGestureRef = useRef(onGestureChange);
  onGestureRef.current = onGestureChange;

  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;

  useEffect(() => {
    if (!enabled) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setStatus('idle');
      setCurrentGesture('none');
      setStatusBadge('');
      onGestureRef.current('none', 0, 0, null);
      return;
    }

    let cancelled = false;

    const start = async () => {
      setStatus('loading');
      setErrorMsg('');
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('当前浏览器不支持摄像头访问（需 HTTPS 或本地环境）');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 480 },
            height: { ideal: 360 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (!landmarkerRef.current) {
          const vision = await FilesetResolver.forVisionTasks(
            'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
          );
          landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
          });
        }

        if (cancelled) return;
        setStatus('ready');

        let lastTime = -1;
        // 多帧防抖稳定器：连续 3 帧识别结果一致才切换稳定手势
        let candidateGesture: GestureType = 'none';
        let candidateStreak = 0;
        let stableGesture: GestureType = 'none';

        // 挥手速度窗口缓存
        const palmHistory: Array<{ t: number; x: number }> = [];
        let lastSwipeAt = 0;
        let badgeResetAt = 0;

        const detectLoop = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          const landmarker = landmarkerRef.current;

          if (video && landmarker && video.readyState >= 2) {
            const now = performance.now();
            if (now - lastTime > 42) {
              lastTime = now;
              const result = landmarker.detectForVideo(video, now);
              const ctx = canvas?.getContext('2d');
              if (ctx && canvas) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
              }

              const hands = result.landmarks || [];
              if (hands.length > 0) {
                // 绘制手部骨架（支持单手/双手）
                if (ctx && canvas) {
                  hands.forEach((hand, hIdx) => {
                    ctx.strokeStyle = hIdx === 0 ? 'rgba(245, 208, 118, 0.75)' : 'rgba(125, 211, 252, 0.75)';
                    ctx.lineWidth = 1.4;
                    for (const [a, b] of HAND_CONNECTIONS) {
                      const ax = (facingMode === 'user' ? 1 - hand[a].x : hand[a].x) * canvas.width;
                      const ay = hand[a].y * canvas.height;
                      const bx = (facingMode === 'user' ? 1 - hand[b].x : hand[b].x) * canvas.width;
                      const by = hand[b].y * canvas.height;
                      ctx.beginPath();
                      ctx.moveTo(ax, ay);
                      ctx.lineTo(bx, by);
                      ctx.stroke();
                    }
                    ctx.fillStyle = hIdx === 0 ? '#f5d076' : '#7dd3fc';
                    for (const pt of hand) {
                      const px = (facingMode === 'user' ? 1 - pt.x : pt.x) * canvas.width;
                      const py = pt.y * canvas.height;
                      ctx.beginPath();
                      ctx.arc(px, py, 2.0, 0, Math.PI * 2);
                      ctx.fill();
                    }
                  });
                }

                // 双手缩放模式：检测两只手掌间距（拉远放大树体，靠近缩小）
                if (hands.length >= 2) {
                  const spread = distance2D(hands[0][9], hands[1][9]); // 约 0.14 ~ 0.72
                  const normSpread = Math.max(0, Math.min(1, (spread - 0.14) / 0.56));
                  palmHistory.length = 0;
                  setStatusBadge('🙌 双手缩放视角');
                  badgeResetAt = now + 260;
                  onGestureRef.current('none', 0, 0, normSpread);
                } else {
                  const hand = hands[0];
                  const rawG = classifyGesture(hand);

                  // 3 帧防抖一致性判断
                  if (rawG === candidateGesture) {
                    candidateStreak++;
                  } else {
                    candidateGesture = rawG;
                    candidateStreak = 1;
                  }
                  if (candidateStreak >= 3 && stableGesture !== candidateGesture) {
                    stableGesture = candidateGesture;
                    setCurrentGesture(stableGesture);
                  }

                  const palm = hand[9];
                  const nx = facingMode === 'user' ? (0.5 - palm.x) * 2 : (palm.x - 0.5) * 2;
                  const ny = (palm.y - 0.5) * 2;

                  // 挥手切图速度检测（260ms 内横向位移 > 0.44）
                  palmHistory.push({ t: now, x: nx });
                  while (palmHistory.length > 0 && now - palmHistory[0].t > 260) {
                    palmHistory.shift();
                  }
                  if (palmHistory.length >= 3 && now - lastSwipeAt > 680) {
                    const dx = nx - palmHistory[0].x;
                    if (Math.abs(dx) > 0.44) {
                      const dir: SwipeDirection = dx > 0 ? 'right' : 'left';
                      lastSwipeAt = now;
                      palmHistory.length = 0;
                      setStatusBadge(dir === 'right' ? '👋 向右挥手' : '👋 向左挥手');
                      badgeResetAt = now + 800;
                      onSwipeRef.current?.(dir);
                    }
                  }

                  if (now > badgeResetAt) {
                    setStatusBadge('');
                  }

                  onGestureRef.current(stableGesture, nx, ny, null);
                }
              } else {
                palmHistory.length = 0;
                candidateGesture = 'none';
                candidateStreak = 0;
                if (stableGesture !== 'none') {
                  stableGesture = 'none';
                  setCurrentGesture('none');
                }
                if (now > badgeResetAt) {
                  setStatusBadge('');
                }
                onGestureRef.current('none', 0, 0, null);
              }
            }
          }
          rafRef.current = requestAnimationFrame(detectLoop);
        };

        rafRef.current = requestAnimationFrame(detectLoop);
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setErrorMsg(err instanceof Error ? err.message : '摄像头或手势模型加载失败');
        }
      }
    };

    start();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [enabled, facingMode]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        {enabled && (
          <button
            type="button"
            className="ghost-btn"
            onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
            title="切换前后摄像头"
            style={{
              padding: '8px 10px',
              borderRadius: 999,
              display: 'flex',
              alignItems: 'center',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={15} />
          </button>
        )}

        <button
          type="button"
          className={enabled ? 'ghost-btn active' : 'gold-btn pulse-gold'}
          onClick={() => onToggle(!enabled)}
          style={{
            padding: '8px 14px',
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          {enabled ? <CameraOff size={15} /> : <Camera size={15} />}
          <span>{enabled ? '关闭手势' : '开启手势交互'}</span>
        </button>
      </div>

      {enabled && (
        <div
          className="glass-panel"
          style={{
            width: 152,
            borderRadius: 14,
            overflow: 'hidden',
            padding: 6,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: 100,
              borderRadius: 10,
              overflow: 'hidden',
              background: '#050814',
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: facingMode === 'user' ? 'scaleX(-1)' : 'none',
                opacity: status === 'ready' ? 0.72 : 0.2,
              }}
            />
            <canvas
              ref={canvasRef}
              width={140}
              height={100}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
              }}
            />
            {status === 'loading' && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  color: '#f5d076',
                }}
              >
                模型唤醒中…
              </div>
            )}
            {status === 'error' && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  padding: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  fontSize: 10,
                  color: '#fca5a5',
                }}
              >
                {errorMsg || '请允许摄像头权限'}
              </div>
            )}
          </div>
          <div
            style={{
              fontSize: 11,
              textAlign: 'center',
              color: statusBadge || currentGesture !== 'none' ? '#f5d076' : 'rgba(248,245,238,0.7)',
              fontWeight: 600,
            }}
          >
            {status === 'ready'
              ? statusBadge || GESTURE_LABELS[currentGesture]
              : '可用鼠标/触控拖拽'}
          </div>
        </div>
      )}
    </div>
  );
};
