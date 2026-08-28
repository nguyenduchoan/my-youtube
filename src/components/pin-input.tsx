"use client";

import { useRef, useState } from "react";

type PinInputProps = Readonly<{
  onChange?: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
}>;

const PIN_LENGTH = 6;

export function PinInput({ onChange, onComplete, disabled = false }: PinInputProps) {
  const [digits, setDigits] = useState<string[]>(Array(PIN_LENGTH).fill(""));
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  function updateDigits(nextDigits: string[]) {
    setDigits(nextDigits);
    const value = nextDigits.join("");
    onChange?.(value);

    if (value.length === PIN_LENGTH) {
      onComplete?.(value);
    }
  }

  function focusInput(index: number) {
    inputRefs.current[index]?.focus();
  }

  function handleChange(index: number, rawValue: string) {
    const values = rawValue.replace(/\D/g, "").slice(0, PIN_LENGTH - index);
    const nextDigits = [...digits];

    if (values.length === 0) {
      nextDigits[index] = "";
      updateDigits(nextDigits);
      return;
    }

    values.split("").forEach((digit, offset) => {
      nextDigits[index + offset] = digit;
    });
    updateDigits(nextDigits);
    focusInput(Math.min(index + values.length, PIN_LENGTH - 1));
  }

  function handleKeyDown(index: number, key: string) {
    if (key === "Backspace" && digits[index] === "" && index > 0) {
      const nextDigits = [...digits];
      nextDigits[index - 1] = "";
      updateDigits(nextDigits);
      focusInput(index - 1);
    }

    if (key === "ArrowLeft" && index > 0) {
      focusInput(index - 1);
    }

    if (key === "ArrowRight" && index < PIN_LENGTH - 1) {
      focusInput(index + 1);
    }
  }

  return (
    <fieldset className="pin-input" disabled={disabled}>
      <legend>Enter the six-digit exit code</legend>
      <p id="pin-help">Use the six-digit code configured by a parent.</p>
      <div className="pin-input__fields" aria-describedby="pin-help">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(element) => {
              inputRefs.current[index] = element;
            }}
            aria-label={`Exit code digit ${index + 1} of ${PIN_LENGTH}`}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            inputMode="numeric"
            maxLength={PIN_LENGTH - index}
            pattern="[0-9]*"
            type="text"
            value={digit}
            onChange={(event) => handleChange(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event.key)}
          />
        ))}
      </div>
    </fieldset>
  );
}
