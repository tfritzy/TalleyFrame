import { useEffect, useState } from "react";
import { DEMO_NOTICE, isDemo } from "../lib/demo";

export const DemoBanner = () => {
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!isDemo) return;
    let timer = 0;
    const onNotice = () => {
      setFlash(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFlash(false), 2500);
    };
    window.addEventListener("demo-notice", onNotice);
    return () => { window.removeEventListener("demo-notice", onNotice); window.clearTimeout(timer); };
  }, []);
  if (!isDemo) return null;
  return (
    <div className={`demo-banner ${flash ? "flash" : ""}`} role="status">{DEMO_NOTICE}</div>
  );
};
