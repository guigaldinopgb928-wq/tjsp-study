"use client";
import {useEffect} from "react";
import {useRouter} from "next/navigation";

export function StudySummaryRefresh({generatedAt}:{generatedAt:number}) {
  const router=useRouter();
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const refresh=()=>{if(document.visibilityState!=="visible")return;clearTimeout(timer);timer=setTimeout(()=>router.refresh(),500);};
    if(generatedAt && Date.now()-generatedAt>5000)refresh();
    window.addEventListener("focus",refresh);
    window.addEventListener("tjsp:study-saved",refresh);
    document.addEventListener("visibilitychange",refresh);
    const interval=setInterval(refresh,60000);
    return()=>{clearTimeout(timer);clearInterval(interval);window.removeEventListener("focus",refresh);window.removeEventListener("tjsp:study-saved",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[generatedAt,router]);
  return null;
}
