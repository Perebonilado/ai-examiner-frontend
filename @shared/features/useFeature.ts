import { useGetMyFeaturesQuery } from "@/api-services/admin.service";

/** Features an admin can switch on or off from the dashboard (Admin, Features). */
export type FeatureKey = "visualize" | "deepDive";

/**
 * Is this feature switched on for the signed-in person? False while the answer is loading and
 * whenever it cannot be read, so a feature never shows by accident (for example when the server
 * is older than the app and has never heard of it).
 */
export const useFeature = (key: FeatureKey): boolean => {
  const { data } = useGetMyFeaturesQuery();
  return !!data?.features?.includes(key);
};
