"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useAnimationControls } from "framer-motion";

const photos = [
    {
        src: "/images/group/2nd-anniversary.webp",
        alt: "云城像素社二周年合照",
        label: "二周年",
    },
    {
        src: "/images/group/group-photo.webp",
        alt: "云城像素社成员合照",
        label: "集体照",
    },
] as const;

export function GroupPhotoStack() {
    const [front, setFront] = useState<0 | 1>(0);
    const [isAnimating, setIsAnimating] = useState(false);
    const isAnimatingRef = useRef(false);
    const [photoSize, setPhotoSize] = useState({ width: 768, height: 432 });
    const stackRef = useRef<HTMLDivElement>(null);
    const back: 0 | 1 = front === 0 ? 1 : 0;
    const photoControls = [useAnimationControls(), useAnimationControls()] as const;

    useEffect(() => {
        const stack = stackRef.current;
        if (!stack) return;

        const updatePhotoSize = () => {
            const { width, height } = stack.getBoundingClientRect();
            if (width > 0 && height > 0) setPhotoSize({ width, height });
        };

        updatePhotoSize();
        const observer = new ResizeObserver(updatePhotoSize);
        observer.observe(stack);
        return () => observer.disconnect();
    }, []);

    const motionDistance = {
        liftX: photoSize.width * 0.040625,
        liftY: photoSize.height * 0.078,
        incomingX: photoSize.width * 0.0305,
        incomingY: photoSize.height * 0.0602,
        stackX: photoSize.width * 0.0203,
        stackY: photoSize.height * 0.0301,
    };
    const backControls = photoControls[back];
    const frontControls = photoControls[front];

    useEffect(() => {
        if (isAnimatingRef.current) return;
        backControls.set({
            x: motionDistance.stackX,
            y: -motionDistance.stackY,
            rotateZ: 2,
            scale: 0.975,
        });
        frontControls.set({ x: 0, y: 0, rotateZ: 0, scale: 1 });
    }, [backControls, frontControls, motionDistance.stackX, motionDistance.stackY]);

    async function switchPhoto() {
        if (isAnimating) return;
        isAnimatingRef.current = true;
        setIsAnimating(true);

        const next: 0 | 1 = front === 0 ? 1 : 0;
        const currentControls = photoControls[front];
        const nextControls = photoControls[next];

        await Promise.all([
            currentControls.start({
                x: motionDistance.liftX * 1.35,
                y: -motionDistance.liftY * 1.2,
                rotateZ: 2.6,
                scale: 1.016,
                transition: { duration: 0.46, ease: [0.25, 0.8, 0.35, 1] },
            }),
            nextControls.start({
                x: motionDistance.stackX * 1.35,
                y: -motionDistance.stackY * 1.35,
                rotateZ: 1.3,
                scale: 0.98,
                transition: { duration: 0.46, ease: [0.25, 0.8, 0.35, 1] },
            }),
        ]);

        setFront(next);
        await new Promise<void>((resolve) => {
            requestAnimationFrame(() => resolve());
        });
        await Promise.all([
            nextControls.start({
                x: 0,
                y: 0,
                rotateZ: 0,
                scale: 1,
                transition: { duration: 0.68, ease: [0.25, 0.8, 0.35, 1] },
            }),
            currentControls.start({
                x: motionDistance.stackX,
                y: -motionDistance.stackY,
                rotateZ: 2,
                scale: 0.975,
                transition: { duration: 0.68, ease: [0.25, 0.8, 0.35, 1] },
            }),
        ]);
        isAnimatingRef.current = false;
        setIsAnimating(false);
    }

    return (
        <div ref={stackRef} className="relative mx-auto mt-8 aspect-[16/9] w-full max-w-3xl md:mt-16">
            {([0, 1] as const).map((index) => {
                const isFront = index === front;

                return (
                    <motion.button
                        key={photos[index].src}
                        type="button"
                        aria-label={`切换到${photos[index].label}`}
                        onClick={switchPhoto}
                        disabled={isAnimating}
                        tabIndex={isFront ? 0 : -1}
                        aria-hidden={!isFront}
                        className="absolute inset-0 block w-full cursor-pointer border border-slate-200/70 bg-white p-2 text-left shadow-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-500"
                        style={{ zIndex: isFront ? 1 : 0, transformOrigin: "center center" }}
                        transformTemplate={(_, generatedTransform) =>
                            generatedTransform === "none"
                                ? "translate3d(0, 0, 0)"
                                : `translate3d(0, 0, 0) ${generatedTransform}`
                        }
                        initial={index === 1 ? { x: motionDistance.stackX, y: -motionDistance.stackY, rotateZ: 2, scale: 0.975 } : false}
                        animate={photoControls[index]}
                    >
                        {/* eslint-disable-next-line @next/next/no-img-element -- 本地合照 */}
                        <img
                            src={photos[index].src}
                            alt={photos[index].alt}
                            className="h-full w-full object-cover ring-1 ring-slate-200/80"
                        />
                    </motion.button>
                );
            })}
        </div>
    );
}
