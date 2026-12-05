import { getUserProfileData } from "@/app/actions/profile";
import { UserProfileView } from "@/components/profile/UserProfileView";
import { requirePageAccess } from "@/lib/server/guard";
import { redirect } from "next/navigation";

export const metadata = {
  title: "My Profile | GasAgency",
};

export default async function GodownKeeperProfilePage() {
  await requirePageAccess("profile");
  const { profile, error } = await getUserProfileData();
  if (error || !profile) {
    redirect("/login");
  }

  return (
    <div className="p-3 sm:p-6">
      <UserProfileView initialProfile={profile} />
    </div>
  );
}
