import type { Metadata } from "next";
import { GenieChat } from "./genie-chat";

export const metadata: Metadata = {
  title: "Genie AI Chat — Twiggy Genie",
  description:
    "Order food conversationally with Twiggy Genie using live menus, dietary and allergen guardrails, and explicit order confirmation.",
};

export default function ChatPage() {
  return <GenieChat />;
}
