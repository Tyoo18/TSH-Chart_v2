import { useEffect, useState } from "react";

export const PORTRAIT_MOBILE_QUERY =
  "(max-width: 767px) and (orientation: portrait)";

export function useIsPortraitMobile(): boolean {
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia(PORTRAIT_MOBILE_QUERY).matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia(PORTRAIT_MOBILE_QUERY);
    const handleChange = (e: MediaQueryListEvent) => setIsPortrait(e.matches);
    setIsPortrait(mq.matches);
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, []);

  return isPortrait;
}
