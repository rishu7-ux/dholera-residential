"use client";

import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuEye, LuEyeOff } from "react-icons/lu";

export default function OmanaLoginIntro() {
  const passwordField = useRef<HTMLInputElement | null>(null);
  const [controlTarget, setControlTarget] = useState<{ id: string; wrap: Element } | null>(null);
  const [visible, setVisible] = useState(false);
  const attach = useCallback((intro: HTMLDivElement | null) => {
    // Keep Payload's original form and field. This control only changes its display type.
    const input = intro?.closest(".login")
      ?.querySelector<HTMLInputElement>(".login__form input[name='password']");
    passwordField.current = input ?? null;
    const wrap = input?.closest(".field-type__wrap");
    setControlTarget(input && wrap ? { id: input.id, wrap } : null);
  }, []);

  return (
    <div className="omana-login-intro" ref={attach}>
      <p className="omana-login-intro__product">Customer Relationship Management</p>
      <h1>Welcome Back</h1>
      <p>Sign in to your CRM account</p>
      {controlTarget && createPortal(
        <button
          type="button"
          className="omana-login-password-toggle"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-controls={controlTarget.id}
          onClick={() => {
            const field = passwordField.current;
            if (!field) return;
            const show = field.type === "password";
            field.type = show ? "text" : "password";
            setVisible(show);
          }}
        >
          {visible ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />}
        </button>,
        controlTarget.wrap,
      )}
    </div>
  );
}
