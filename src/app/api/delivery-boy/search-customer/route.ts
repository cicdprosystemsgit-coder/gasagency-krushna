import { NextRequest, NextResponse } from "next/server";
import { customerEncryptedSearch } from "@/lib/server/crypto/search";
import { checkPermission } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { withRouteAuth, toSession } from "@/lib/server/guard";

export const GET = withRouteAuth(async (req: NextRequest, ctx) => {
  try {
    const session = toSession(ctx);
    // Either permission is enough, so this check stays inline (the guard takes one permission).
    const canSearch =
      (await checkPermission(session.userId, "deliveries", "read")) ||
      (await checkPermission(session.userId, "customers", "read"));
    if (!canSearch) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();

    if (!q || q.length < 1) {
      return NextResponse.json({ customers: [] });
    }

    const cleanQ = q.replace(/[\s\-_]/g, "");

    // Quick indexed search (phone/address are encrypted: blind-index search)
    const encrypted = await customerEncryptedSearch(session.agencyId!, cleanQ.length >= 4 && /^d+$/.test(cleanQ) ? cleanQ : q);
    const customers = await prisma.customer.findMany({
      where: {
        agencyId: session.agencyId,
        isActive: true,
        isDeleted: false,
        OR: [
          { customerCode: { contains: q, mode: "insensitive" } },
          { customerCode: { contains: cleanQ, mode: "insensitive" } },
          { name: { contains: q, mode: "insensitive" } },
          ...encrypted,
        ],
      },
      select: {
        id: true,
        name: true,
        phone: true,
        address: true,
        type: true,
        customerCode: true,
        contactPerson: true,
        businessType: true,
      },
      take: 15,
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ customers });
  } catch (error) {
    console.error("Error searching customers:", error);
    return NextResponse.json({ error: "Failed to search customers" }, { status: 500 });
  }
});
