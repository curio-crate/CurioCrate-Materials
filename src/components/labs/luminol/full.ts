"use client";

// Everything the full Luminol case needs beyond the demo: its ~90 tasks, the manual's pages, the forms, the end
// screen and Curie. The full lab (LabRunner) imports this up front, so nothing blinks in as it loads. The /demo page
// doesn't, so a Chromebook on the demo never downloads the case (PLAN.md §6: under 170 KB of JavaScript).
import "./case-tasks";
import { CurieChat } from "@/components/curie/CurieChat";
import { DecidePanel, Done, FormPage } from "./Forms";
import { Certificate, StoryPage } from "./Pages";
import { registerParts } from "./parts";

export const FULL_PARTS = { CurieChat, DecidePanel, Done, FormPage, Certificate, StoryPage };
registerParts(FULL_PARTS);
