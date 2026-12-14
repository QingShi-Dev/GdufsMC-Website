"use client";

/**
 * News 顶部轮播图 — 大图 + 文字 + dot + 左右按钮
 * - 5 张精选 (carousel prop 控制)
 * - 自动轮播 6s, hover 暂停, 切图时重置计时
 * - framer-motion 左右滑动 (direction: 1=从右, -1=从左), iOS ease
 * - 键盘: ←/→ 切图 (会跳过 input/textarea/contenteditable)
 * - 响应式: sm 以下隐藏左右按钮 (用 dot 切)
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as RMouseEvent,
  type TouchEvent as RTouchEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import Link from "next/link";
import { cn } from "@/lib/global/utils";
import { CATEGORY_BADGE_CLASS } from "@/lib/news/types";
import type { NewsItem } from "@/lib/news/types";

const AUTO_PLAY_MS = 6000;

/** 滑动方向 variants — direction: 1 = 从右滑入(下一张), -1 = 从左滑入(上一张) */
const slideVariants = {
  enter: (dir: number) => ({ x: dir > 0 ? "100%" : "-100%" }),
  center: { x: 0 },
  exit: (dir: number) => ({ x: dir > 0 ? "-100%" : "100%" }),
};

/** 计算 wrap-around 后的方向: 取最短路径 */
function calcDirection(from: number, to: number, len: number): 1 | -1 {
  if (len <= 1) return 1;
  const diff = to - from;
  if (Math.abs(diff) <= len / 2) {
    return diff >= 0 ? 1 : -1;
  }
  return diff > 0 ? -1 : 1;
}

/** 键盘事件是否应该忽略 (用户在 input/textarea/contenteditable 里) */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export function HeroCarousel({ items }: { items: NewsItem[] }) {
  const [active, setActive] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const elapsedRef = useRef(0);
  const pausedRef = useRef(false);
  const progressCycleRef = useRef(0);

  // 派生值: items 缩短时把 active 钳到合法范围
  // (不是 hook, 不影响 hook 顺序; hook 必须在所有 early return 之前)
  const safeActive = items.length > 0 ? Math.min(active, items.length - 1) : 0;

  const goTo = useCallback(
    (i: number) => {
      if (items.length === 0) return;
      const target = ((i % items.length) + items.length) % items.length;
      if (target === safeActive) return;
      progressCycleRef.current += 1;
      elapsedRef.current = 0;
      setProgress(0);
      setDirection(calcDirection(safeActive, target, items.length));
      setActive(target);
    },
    [safeActive, items.length],
  );

  // 同一帧进度同时驱动指示条和自动切换，暂停后从已走过的位置续播。
  useEffect(() => {
    if (paused || items.length <= 1) return;

    let frameId = 0;
    const progressCycle = progressCycleRef.current;
    const startedAt = performance.now() - elapsedRef.current;
    const updateProgress = (now: number) => {
      elapsedRef.current = Math.min(now - startedAt, AUTO_PLAY_MS);
      const nextProgress = elapsedRef.current / AUTO_PLAY_MS;
      setProgress(nextProgress);
      if (nextProgress >= 1) {
        goTo(safeActive + 1);
        return;
      }
      frameId = requestAnimationFrame(updateProgress);
    };

    frameId = requestAnimationFrame(updateProgress);
    return () => {
      cancelAnimationFrame(frameId);
      if (pausedRef.current && progressCycleRef.current === progressCycle) {
        elapsedRef.current = Math.min(performance.now() - startedAt, AUTO_PLAY_MS);
      }
    };
  }, [safeActive, paused, items.length, goTo]);

  // 触摸滑动切换 — 移动端左右滑切换图片 (用户要求)
  //   - 阈值 50px 触发切换, 方向判定阈值 10px (避免误触)
  //   - 一次手势只切一次 (switched 标记), 想切多张需抬起再滑
  //   - 滑动后**不**打开详情页 (用户要求):
  //     - 浏览器 swipe 行为 (touchmove > ~10px) 通常不合成 click
  //     - 即便触发了 click, onClickCapture 用 touchRef.switched 拦截, preventDefault 阻止 Link history.push
  //   - 短距离移动 (< 10px) → browser 视为 tap → switched=false → Link 正常跳详情页 ✓
  //   - 为什么用 ref 而不是 state: state 更新异步, 同步访问 ref 才能在 onClickCapture 里读到最新手势状态
  const touchRef = useRef({
    startX: 0,
    startY: 0,
    judged: false,
    horizontal: false,
    switched: false,
  });
  const SWIPE_THRESHOLD = 50;
  const DIRECTION_THRESHOLD = 10;

  const onTouchStart = (e: RTouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (!t) return;
    touchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      judged: false,
      horizontal: false,
      switched: false,
    };
  };


  // touchend 立即 reset switched, 不等下次 onTouchStart
  //   - 浏览器 swipe 行为可能不合成 click → switched 一直 true 到下次触摸
  //   - 立即 reset 后, 期间用户连续快速点同一位置 (双击) 不会被误判为 swipe 后被拦截
  //   - 仍然比 browser 的 tap 判定 (~300ms timeout) 快, 用户感知不到差别
const onTouchEnd = () => {
    touchRef.current.switched = false;
  };

  // native touchmove listener — React 18 移动端 onTouchMove 默认 passive, 调 preventDefault() 被浏览器忽略
  //   - 用户要求 #6: preventDefault 必须真的生效才能阻止 iOS edge swipe history.back/forward
  //   - 直接挂 native { passive: false } listener, preventDefault 真正起作用
  //   - 挂在外层 div 的 ref 上 (跟 touchAction: pan-y 配合: 浏览器只处理垂直 pan, 水平 JS 全权)
  const carouselRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = carouselRef.current;
    if (!el) return;
    const handler = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = touchRef.current;
      const t = e.touches[0];
      if (!t) return;
      const dx = t.clientX - touch.startX;
      const dy = t.clientY - touch.startY;

      if (!touch.judged) {
        if (
          Math.abs(dx) > DIRECTION_THRESHOLD ||
          Math.abs(dy) > DIRECTION_THRESHOLD
        ) {
          touch.judged = true;
          touch.horizontal = Math.abs(dx) > Math.abs(dy) * 1.2;
        }
      }

      if (touch.judged && touch.horizontal && !touch.switched) {
        // preventDefault 真的能阻止浏览器默认 (passive: false) — iOS edge swipe / Android Chrome pan
        e.preventDefault();
        if (Math.abs(dx) > SWIPE_THRESHOLD) {
          touch.switched = true;
          goTo(safeActive + (dx < 0 ? 1 : -1));
        }
      }
    };
    el.addEventListener("touchmove", handler, { passive: false });
    return () => el.removeEventListener("touchmove", handler);
  }, [goTo, safeActive]);

  // Link 点击拦截 — 滑动切换后阻止进入详情页 (用户要求)
  //   - capture phase 早于 React Link 自己的 handler, 能 preventDefault 阻止 history.push
  //   - 重置 switched, 后续普通点击 (无 touch) 仍能正常跳详情页
  const onLinkClickCapture = (e: RMouseEvent) => {
    if (touchRef.current.switched) {
      e.preventDefault();
      e.stopPropagation();
      touchRef.current.switched = false;
    }
  };

  // 键盘导航
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.key === "ArrowLeft") goTo(safeActive - 1);
      else if (e.key === "ArrowRight") goTo(safeActive + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [safeActive, goTo]);

  // early return 必须在所有 hook 之后
  if (items.length === 0) return null;

  const current = items[safeActive];
  // safeActive 来自 modulo, 理论上必合法; 但 noUncheckedIndexedAccess 要求显式守门
  if (!current) return null;

  return (
    <div
      ref={carouselRef}
      className="group relative"
      // touchAction: "pan-y" 让浏览器只处理垂直 pan + tap, 水平 swipe 完全交给 JS 处理
      //   - 用户要求 #6: 移动端左右滑动 carousel 不被浏览器 edge swipe (history.back/forward) 截胡
      //   - iOS Safari 默认在屏幕左/右边缘水平滑动触发 history.back/forward
      //   - touchAction: "pan-y" 告诉浏览器: 水平 pan 是 app 的事, 别处理 → carousel 自己的 native touchmove (passive: false) 接管
      //   - 垂直 pan (page scroll) 不受影响, 用户可以正常滚页面
      style={{ touchAction: "pan-y" }}
      onMouseEnter={() => {
        pausedRef.current = true;
        setPaused(true);
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
        setPaused(false);
      }}
    >
      {/* 大图区 — 21:9 比例, 整块可点击进详情 (移动端可左右滑切换, 滑动后不跳) */}
      <Link
        href={`/news/${current.slug}`}
        onClickCapture={onLinkClickCapture}
        onTouchStart={onTouchStart}
        // onTouchEnd 还在 React (因为 React passive 默认对 touchstart 也 passive, 但 touchend 不调 preventDefault 没事)
        onTouchEnd={onTouchEnd}
        // 不在 <Link> 上挂 onTouchMove — React 18 移动端默认 passive listener, preventDefault() 被忽略
        // native touchmove listener 挂在外层 carouselRef 上 (useEffect, { passive: false }), 真正能 preventDefault
        className="block relative min-h-[12.5rem] sm:aspect-[21/7] rounded-xl overflow-hidden bg-slate-100 border border-slate-200/80 shadow-sm shadow-slate-900/[0.04] cursor-pointer"
        role="region"
        aria-roledescription="carousel"
        aria-label={`新闻轮播 — 当前: ${current.title}`}
      >
        <AnimatePresence custom={direction} initial={false}>
          <motion.div
            key={current.slug}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{
              // 注意: framer-motion v12 transition 必须有顶层 type (v12 严格 transition 检查)
              //   x 用 tween, 其它属性用 default
              //   之前没顶层 type 在某些情况下触发 TypeError: Cannot read properties of undefined (reading 'startTime')
              type: "tween",
              x: { type: "tween", ease: [0.32, 0.72, 0, 1], duration: 0.75 },
            }}
            className="absolute inset-0"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- 本地图 */}
            <img
              src={current.cover}
              alt={current.title}
              className="absolute inset-0 w-full h-full object-cover"
            />
            {/* 渐变 overlay 让底部文字可读 */}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-900/30 via-slate-900/8 to-transparent" />

            {/* 底部文字 */}
            <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 sm:p-8 sm:pb-6">
              <div className="flex items-center gap-2 mb-1 sm:mb-3">
                <span
                  className={cn(
                    "text-[0.6875rem] sm:text-[0.75rem] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider border-1",
                    CATEGORY_BADGE_CLASS[current.category] ?? CATEGORY_BADGE_CLASS["公告"],
                  )}
                >
                  {current.category}
                </span>
                {current.badge && (
                  <span className="text-[0.6875rem] sm:text-[0.75rem] font-semibold px-2 py-0.5 rounded-md bg-rose-500 text-white">
                    {current.badge}
                  </span>
                )}
                <time className="text-[0.9375rem] sm:text-[1rem] text-white font-semibold tabular-nums ml-2">
                  {current.date}
                </time>
              </div>
              <h2 className="text-[1.375rem] sm:text-[1.875rem] font-bold text-white leading-tight sm:mb-2 max-w-2xl">
                {current.title}
              </h2>
              <p className="hidden sm:flex text-[0.875rem] text-white/80 leading-relaxed max-w-2xl line-clamp-2">
                {current.summary}
              </p>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* 左右按钮 — sm 以上显示, stopPropagation 避免触发 Link 跳转 */}
        {items.length > 1 && (
          <>
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                goTo(safeActive - 1);
              }}
              aria-label="上一条"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-700/90 items-center justify-center shadow-md opacity-0 group-hover:opacity-100 transition-opacity z-10"
            >
              <IconChevronLeft className="w-6.5 h-6.5" />
            </button>
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                goTo(safeActive + 1);
              }}
              aria-label="下一条"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-700/90 items-center justify-center shadow-md opacity-0 group-hover:opacity-100 transition-opacity z-10"
            >
              <IconChevronRight className="w-6.5 h-6.5" />
            </button>
          </>
        )}
      </Link>

      {/* 进度指示器：当前条填满时自动切换到下一张 */}
      {items.length > 1 && (
        <div className="mt-4.5 flex items-center justify-center gap-1.5">
          {items.map((it, i) => (
            <button
              key={it.slug}
              onClick={(e) => {
                e.preventDefault();
                goTo(i);
              }}
              aria-label={`跳到第 ${i + 1} 条: ${it.title}`}
              aria-current={i === safeActive ? "true" : undefined}
              className={cn(
                "relative h-2.5 rounded-full transition-all",
                i === safeActive
                  ? "w-8.5 overflow-hidden bg-emerald-300/75"
                  : "w-2.5 bg-slate-300 hover:bg-slate-400 cursor-pointer",
              )}
            >
              {i === safeActive && (
                <span
                  key={`${it.slug}-${safeActive}`}
                  aria-hidden="true"
                  className="absolute inset-0 origin-left rounded-full bg-emerald-400"
                  style={{ transform: `scaleX(${progress})` }}
                />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
