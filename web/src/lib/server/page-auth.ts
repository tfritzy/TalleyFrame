import { redirect } from "next/navigation";
import { currentUser, type UserActor } from "./actor";

export const requirePageUser = async (path: string): Promise<UserActor> => {
  const user = await currentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(path)}`);
  return user;
};
