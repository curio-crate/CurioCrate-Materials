"use client";

import { useState } from "react";

export function ClassCodeInput({
  initialCode,
  describedBy,
  shake,
}: {
  initialCode?: string;
  describedBy: string;
  shake?: boolean;
}) {
  const [value, setValue] = useState((initialCode ?? "").toUpperCase());

  return (
    <input
      id="class-code"
      name="code"
      className="input input-code"
      required
      minLength={6}
      maxLength={8}
      pattern="[A-Za-z \-]{6,8}"
      title="6 letters"
      autoComplete="off"
      autoCapitalize="characters"
      spellCheck={false}
      value={value}
      onChange={(e) => setValue(e.target.value.toUpperCase())}
      aria-describedby={describedBy}
      data-shake={shake ? "true" : undefined}
    />
  );
}
