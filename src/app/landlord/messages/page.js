import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import MessagesClient from "./MessagesClient";

export const dynamic = "force-dynamic";

export default async function MessagesPage({ searchParams }) {
  const session = await getServerSession(authOptions);
  if (!session || !["LANDLORD", "ADMIN"].includes(session.user.role)) {
    redirect("/login");
  }

  // ⚠️ FEATURE FLAG: Check if WhatsApp is enabled
  const whatsappEnabled = process.env.WHATSAPP_ENABLED === "true";
  if (!whatsappEnabled) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-6">
        <div className="bg-white rounded-3xl shadow-2xl p-12 max-w-md text-center border border-slate-200">
          <div className="w-20 h-20 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-3">WhatsApp Temporarily Disabled</h1>
          <p className="text-slate-600 leading-relaxed mb-6">
            WhatsApp messaging is currently disabled for compliance reasons. It will be re-enabled once compliance issues are resolved.
          </p>
          <a 
            href="/landlord" 
            className="inline-block px-6 py-3 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 transition-colors"
          >
            Back to Dashboard
          </a>
        </div>
      </div>
    );
  }

  const { id } = await searchParams;

  // Fetch all conversations for sidebar list
  let conversations = [];
  let activeConversation = null;

  try {
    conversations = await prisma.whatsAppConversation.findMany({
      orderBy: { lastMessageAt: "desc" },
      include: {
        tenant: { include: { user: true } },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    // If a specific conversation is requested, load it with all messages
    if (id) {
      activeConversation = await prisma.whatsAppConversation.findUnique({
        where: { id },
        include: {
          tenant: { include: { user: true } },
          messages: { orderBy: { createdAt: "asc" } },
        },
      });

      // Mark inbound messages as read
      if (activeConversation) {
        await prisma.whatsAppMessage.updateMany({
          where: { conversationId: id, direction: "INBOUND", read: false },
          data: { read: true },
        });
        await prisma.whatsAppConversation.update({
          where: { id },
          data: { unreadCount: 0 },
        });
        // Reflect cleared unread in the list too
        conversations = conversations.map(c =>
          c.id === id ? { ...c, unreadCount: 0 } : c
        );
      }
    }
  } catch {
    // Tables may not exist yet before db push — render empty state
  }

  return (
    <MessagesClient
      conversations={conversations}
      activeConversation={activeConversation}
    />
  );
}
