"use client";

import { CheckCircleIcon, CircleNotchIcon } from "@phosphor-icons/react/dist/ssr";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ComponentPropsWithoutRef,
  type ComponentPropsWithRef,
  type ReactNode,
} from "react";
import Tilt from "react-parallax-tilt";

export type ReceiptPrinterStage = "processing" | "printing" | "complete";
export type ReceiptFeedMotion = "smooth" | "stepped";

export type ReceiptPrinterRootProps = Omit<
  ComponentPropsWithoutRef<"section">,
  "children"
> & {
  /** Disables all stage transitions when false. */
  animate?: boolean;
  children: ReactNode;
  /** Controls whether the paper feeds continuously or one line at a time. */
  feedMotion?: ReceiptFeedMotion;
  stage: ReceiptPrinterStage;
};

export type ReceiptPrinterMachineProps = ComponentPropsWithoutRef<"div">;
export type ReceiptPrinterHeaderProps = ComponentPropsWithoutRef<"div">;
export type ReceiptPrinterScreenProps = ComponentPropsWithoutRef<"div">;
export type ReceiptPrinterOutputProps = ComponentPropsWithoutRef<"div">;
export type ReceiptPrinterPaperProps = ComponentPropsWithRef<"article">;
export type ReceiptPrinterStatusProps = ComponentPropsWithoutRef<"div">;

type ReceiptPrinterContextValue = {
  animate: boolean;
  feedMotion: ReceiptFeedMotion;
  shouldMove: boolean;
  stage: ReceiptPrinterStage;
};

const ReceiptPrinterContext = createContext<ReceiptPrinterContextValue | null>(
  null,
);

const easeOut = [0.23, 1, 0.32, 1] as const;
const easeInOut = [0.77, 0, 0.175, 1] as const;

const hoverTiltMedia =
  "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

function subscribeToHoverTilt(listener: () => void) {
  const media = window.matchMedia(hoverTiltMedia);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function getHoverTiltSnapshot() {
  return window.matchMedia(hoverTiltMedia).matches;
}

function getServerHoverTiltSnapshot() {
  return false;
}

const paperHidden = "translateY(calc(-100% + 2px))";
const paperVisible = "translateY(0%)";
export const receiptPrintDuration = 1750;

const printingTransformKeyframes = [
  paperHidden,
  "translateY(-91%)",
  "translateY(-91%)",
  "translateY(-81%)",
  "translateY(-81%)",
  "translateY(-70%)",
  "translateY(-70%)",
  "translateY(-58%)",
  "translateY(-58%)",
  "translateY(-45%)",
  "translateY(-45%)",
  "translateY(-32%)",
  "translateY(-32%)",
  "translateY(-20%)",
  "translateY(-20%)",
  "translateY(-10%)",
  "translateY(-10%)",
  "translateY(-3%)",
  "translateY(-3%)",
  paperVisible,
];

const printingKeyframeTimes = [
  0, 0.075, 0.105, 0.18, 0.21, 0.285, 0.315, 0.39, 0.42, 0.495, 0.525, 0.6,
  0.63, 0.705, 0.735, 0.81, 0.84, 0.915, 0.945, 1,
];

const statusLabels: Record<ReceiptPrinterStage, string> = {
  processing: "Processing your ticket",
  printing: "Printing your ticket",
  complete: "Ticket ready",
};

function withClassName(base: string, className?: string) {
  return className ? `${base} ${className}` : base;
}

function useReceiptPrinter(component: string) {
  const context = useContext(ReceiptPrinterContext);

  if (!context) {
    throw new Error(`${component} must be used inside ReceiptPrinter.Root.`);
  }

  return context;
}

function ReceiptPrinterRoot({
  "aria-label": ariaLabel = "Ticket printer",
  animate = true,
  children,
  className,
  feedMotion = "stepped",
  stage,
  ...props
}: ReceiptPrinterRootProps) {
  const shouldReduceMotion = useReducedMotion();
  const context = {
    animate,
    feedMotion,
    shouldMove: animate && !shouldReduceMotion,
    stage,
  };

  return (
    <ReceiptPrinterContext.Provider value={context}>
      <section
        aria-label={ariaLabel}
        className={withClassName("receipt-printer", className)}
        data-stage={stage}
        {...props}
      >
        {children}
      </section>
    </ReceiptPrinterContext.Provider>
  );
}

function ReceiptPrinterMachine({
  children,
  className,
  ...props
}: ReceiptPrinterMachineProps) {
  return (
    <div className={withClassName("receipt-printer__machine", className)} {...props}>
      {children}
      <div aria-hidden="true" className="receipt-printer__slot" />
    </div>
  );
}

function ReceiptPrinterHeader({
  className,
  ...props
}: ReceiptPrinterHeaderProps) {
  return (
    <div className={withClassName("receipt-printer__header", className)} {...props} />
  );
}

function ReceiptPrinterScreen({
  children,
  className,
  ...props
}: ReceiptPrinterScreenProps) {
  return (
    <div className={withClassName("receipt-printer__screen", className)} {...props}>
      <div className="receipt-printer__screen-content">{children}</div>
    </div>
  );
}

function StatusIndicator({
  animate,
  move,
  stage,
}: {
  animate: boolean;
  move: boolean;
  stage: ReceiptPrinterStage;
}) {
  const isComplete = stage === "complete";
  const indicator = isComplete ? "complete" : "working";

  return (
    <span aria-hidden="true" className="receipt-printer__indicator">
      <AnimatePresence initial={false} mode="sync">
        <motion.span
          animate={{ opacity: 1, transform: "scale(1)" }}
          className="receipt-printer__indicator-symbol"
          data-indicator={indicator}
          exit={{
            opacity: animate ? 0 : 1,
            transform: move ? "scale(0.96)" : "scale(1)",
          }}
          initial={{
            opacity: animate ? 0 : 1,
            transform: move ? "scale(0.94)" : "scale(1)",
          }}
          key={indicator}
          transition={{ duration: animate ? 0.16 : 0, ease: easeOut }}
        >
          {isComplete ? (
            <CheckCircleIcon size={18} weight="fill" />
          ) : (
            <CircleNotchIcon
              className={move ? "receipt-printer__spinner" : undefined}
              size={18}
              weight="bold"
            />
          )}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function ReceiptPrinterStatus({
  children,
  className,
  ...props
}: ReceiptPrinterStatusProps) {
  const { animate, shouldMove, stage } = useReceiptPrinter("ReceiptPrinter.Status");
  const label = children ?? statusLabels[stage];

  return (
    <div className={withClassName("receipt-printer__status", className)} {...props}>
      <StatusIndicator animate={animate} move={shouldMove} stage={stage} />
      <div className="receipt-printer__status-content" role="status">
        <AnimatePresence initial={false} mode="wait">
          <motion.div
            animate={{ opacity: 1, transform: "translateY(0px)" }}
            className="receipt-printer__status-label"
            exit={{
              opacity: animate ? 0 : 1,
              transform: shouldMove ? "translateY(-4px)" : "translateY(0px)",
            }}
            initial={{
              opacity: animate ? 0 : 1,
              transform: shouldMove ? "translateY(4px)" : "translateY(0px)",
            }}
            key={stage}
            transition={{ duration: animate ? 0.18 : 0, ease: easeOut }}
          >
            {label}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function ReceiptPrinterPaper({ className, ...props }: ReceiptPrinterPaperProps) {
  const { stage } = useReceiptPrinter("ReceiptPrinter.Paper");
  const canTilt = useSyncExternalStore(
    subscribeToHoverTilt,
    getHoverTiltSnapshot,
    getServerHoverTiltSnapshot,
  );
  const tiltEnabled = stage === "complete" && canTilt;

  return (
    <Tilt
      className="receipt-printer__ticket"
      perspective={1100}
      tiltEnable={tiltEnabled}
      tiltMaxAngleX={6}
      tiltMaxAngleY={6}
      scale={tiltEnabled ? 1.018 : 1}
      transitionEasing="cubic-bezier(0.23, 1, 0.32, 1)"
      transitionSpeed={220}
    >
      <article className={withClassName("receipt-printer__paper", className)} {...props} />
    </Tilt>
  );
}

function ReceiptPrinterOutput({
  children,
  className,
  ...props
}: ReceiptPrinterOutputProps) {
  const { animate, feedMotion, shouldMove, stage } = useReceiptPrinter(
    "ReceiptPrinter.Output",
  );
  const isReceiptVisible = stage !== "processing";
  const shouldUseSteppedFeed =
    feedMotion === "stepped" && stage === "printing" && shouldMove;

  let paperPosition: string | string[] = paperVisible;
  if (shouldUseSteppedFeed) {
    paperPosition = printingTransformKeyframes;
  } else if (!isReceiptVisible && shouldMove) {
    paperPosition = paperHidden;
  }

  return (
    <div className={withClassName("receipt-printer__output", className)} {...props}>
      {isReceiptVisible && (
        <div aria-hidden="true" className="receipt-printer__output-shadow" />
      )}
      <motion.div
        animate={{ opacity: isReceiptVisible ? 1 : 0, transform: paperPosition }}
        aria-hidden={stage !== "complete"}
        className="receipt-printer__feed"
        initial={false}
        transition={{
          opacity: { duration: animate ? 0.16 : 0, ease: easeOut },
          transform: {
            duration: shouldMove ? receiptPrintDuration / 1000 : 0,
            ease: shouldUseSteppedFeed ? "linear" : easeInOut,
            times: shouldUseSteppedFeed ? printingKeyframeTimes : undefined,
          },
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

export const ReceiptPrinter = {
  Header: ReceiptPrinterHeader,
  Machine: ReceiptPrinterMachine,
  Output: ReceiptPrinterOutput,
  Paper: ReceiptPrinterPaper,
  Root: ReceiptPrinterRoot,
  Screen: ReceiptPrinterScreen,
  Status: ReceiptPrinterStatus,
};
