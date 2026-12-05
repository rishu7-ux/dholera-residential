"use client";

import { useEffect, useRef } from "react";
import { useDocumentInfo, useForm } from "@payloadcms/ui";
import { useSearchParams } from "next/navigation";

/** The dedicated create link presets the native Users form; saved accounts are never changed. */
export default function IndividualSalespersonDefaults() {
  const { id } = useDocumentInfo();
  const { dispatchFields } = useForm();
  const params = useSearchParams();
  const initialized = useRef(false);
  useEffect(() => {
    if (id || params.get("individual") !== "1" || initialized.current) return;
    initialized.current = true;
    for (const [path, value] of Object.entries({ role: "salesperson", salespersonType: "individual", active: true, eligibleForAssignment: true })) {
      dispatchFields({ type: "UPDATE", path, value });
    }
  }, [id, params, dispatchFields]);
  return null;
}
