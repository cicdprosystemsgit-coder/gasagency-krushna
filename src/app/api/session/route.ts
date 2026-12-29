import { getSession, rollSessionForNext6Hours, shouldRollSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { DEFAULT_PERMISSIONS, getUserTabPermissionsMap } from "@/lib/rbac";
import { authorizeFromSession } from "@/lib/server/guard";
import { getAgencyAccess } from "@/lib/server/subscription-lock";
import type { AgencyAccess } from "@/lib/subscription-access";

export const dynamic = "force-dynamic";

export async function GET() {
  const token = await getSession();
  // Same fresh-DB check as withRouteAuth (user active, agency unchanged and ACTIVE), but
  // every denial is a 401 here: the dashboard layouts treat 401 as "session ended".
  const auth = await authorizeFromSession(token, { allowSystemAdmin: true });
  if (!token || !auth.ok) {
    return NextResponse.json(
      { error: "No session" },
      {
        status: 401,
        headers: {
          "Cache-Control": "no-store, max-age=0, must-revalidate",
        },
      }
    );
  }
  // Role / agency / custom role come from the DB, not the (up to 6h old) token.
  const session = {
    ...token,
    role: auth.ctx.role,
    agencyId: auth.ctx.agencyId || null,
    customRoleId: auth.ctx.customRoleId,
    customRole: auth.ctx.customRoleId === token.customRoleId ? token.customRole : null,
    name: auth.ctx.name,
    email: auth.ctx.email,
  };

  // Rolling refresh: roll only past half of the access token's own lifetime (M2),
  // revoking the previous refresh token (V29).
  if (shouldRollSession(token)) {
    await rollSessionForNext6Hours(session.userId).catch(() => {});
  }

  let enabledFeatures: string[] = [];
  let themeColor = "#2563eb";
  let logoBase64: string | null = null;
  let agencyName: string | null = null;
  let customRolePermissions: { resource: string; action: string; isAllowed: boolean }[] = [];
  let tabPermissions: Record<string, string[]> | null = null;
  let subscriptionAccess: AgencyAccess | null = null;

  if (session.agencyId) {
    subscriptionAccess = await getAgencyAccess(session.agencyId);

    const agency = await prisma.agency.findUnique({
      where: { id: session.agencyId },
      select: {
        enabledFeatures: true,
        themeColor: true,
        logoBase64: true,
        name: true,
      },
    });
    if (agency) {
      enabledFeatures = agency.enabledFeatures;
      themeColor = agency.themeColor;
      logoBase64 = agency.logoBase64;
      agencyName = agency.name;
    }

    if (session.customRoleId) {
      // 1. Fetch DB overrides for this custom role
      const overrides = await prisma.rolePermission.findMany({
        where: {
          agencyId: session.agencyId,
          role: session.customRoleId,
        },
        select: {
          resource: true,
          action: true,
          isAllowed: true,
        },
      });

      if (overrides.length > 0) {
        customRolePermissions = overrides;
      } else {
        // 2. Fetch the custom role base role template defaults
        const customRoleObj = await prisma.customRole.findUnique({
          where: { id: session.customRoleId },
          select: { baseRole: true },
        });

        if (customRoleObj) {
          const basePermissions = DEFAULT_PERMISSIONS[customRoleObj.baseRole];
          if (basePermissions) {
            for (const [resource, actions] of Object.entries(basePermissions)) {
              for (const action of actions) {
                customRolePermissions.push({
                  resource,
                  action,
                  isAllowed: true,
                });
              }
            }
          }
        }
      }
    }

    tabPermissions = await getUserTabPermissionsMap(
      session.userId,
      session.role,
      session.customRoleId,
      session.agencyId
    );
  }

  return NextResponse.json(
    {
      name: session.name,
      role: session.role,
      email: session.email,
      enabledFeatures,
      themeColor,
      logoBase64,
      agencyName,
      customRole: session.customRole || null,
      customRoleId: session.customRoleId || null,
      customRolePermissions,
      tabPermissions,
      // Read-only lock state (docs/SUBSCRIPTION_LOCK_PLAN.md). Null for SYSTEM_ADMIN.
      subscriptionAccess,
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0, must-revalidate",
      },
    }
  );
}
