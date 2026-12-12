import React from "react";
import styles from "./LoadingCards.module.css";

const LoadingCards = () => {
  return (
    <>
      {Array.from({ length: 12 }).map((_, i) => (
        <div
          key={i}
          className={`card relative aspect-video min-h-48 w-full overflow-hidden bg-slate-900 shadow-lg ${styles.loadingCard}`}
          aria-hidden="true"
        >
          <div className="skeleton absolute inset-0 rounded-none bg-slate-800" />
          <div className="absolute inset-x-3 top-3 flex justify-between gap-2">
            <div className="skeleton bg-slate-600 h-6 w-24 rounded-full" />
            <div className="skeleton bg-slate-600 h-6 w-14 rounded-full" />
          </div>
          <div className="card-body relative mt-auto flex-none gap-2 px-4 pb-3 pt-8">
            <div className="skeleton bg-slate-600 h-5 w-1/2" />
            <div className="flex h-5 items-center justify-between gap-3">
              <div className="skeleton bg-slate-600 h-4 w-1/3" />
              <div className="skeleton bg-slate-600 h-4 w-1/4" />
              <div className="skeleton bg-slate-600 h-4 w-1/4" />
            </div>
          </div>
        </div>
      ))}
    </>
  );
};

export default LoadingCards;
