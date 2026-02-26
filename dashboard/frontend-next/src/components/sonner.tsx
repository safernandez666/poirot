"use client";

import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      position="bottom-right"
      toastOptions={{
        style: {
          background: "#1a1a25",
          border: "1px solid #2a2a3a",
          color: "#fafafa",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
