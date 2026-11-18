"use client";

/**
 * GSAP, registered once for the whole app. Import gsap, ScrollTrigger and
 * useGSAP from here so the plugins are always registered before use.
 * Only call them inside useGSAP (or an effect): never during server render.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** The event the website's "jump to lightspeed" controls send to the warp starfield. */
export const WARP_EVENT = "nightfall:warp";

export function jumpToLightspeed() {
  window.dispatchEvent(new Event(WARP_EVENT));
}

export { gsap, ScrollTrigger, useGSAP };
