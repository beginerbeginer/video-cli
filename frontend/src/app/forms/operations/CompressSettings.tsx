import { CrfField } from "@/components/form/CrfField";

import type { SettingsProps } from "../form-types";

export function CompressSettings({ field }: SettingsProps) {
  return <CrfField {...field("crf_raw")} />;
}
