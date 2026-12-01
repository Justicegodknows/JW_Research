import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { BUTTON_LABEL, CONTROL_H, CONTROL_H_SM, CTA, ICON_BUTTON, INPUT_H } from "@/lib/ui/tokens";

/*
 * Buttons — docs/design-system/03-components.md#button: sharp, the label at
 * medium weight. Primary is the filled primary block (one per view), Secondary
 * is the card surface with a 1 px border, Ghost has no surface, Destructive is the red
 * fill. Hover and press feedback come from motion.css (the ink tint, `.cta`),
 * not from per-variant colour swaps, so every variant reads the same way.
 */
const buttonVariants = cva(
  `inline-flex items-center justify-center gap-2 whitespace-nowrap ${BUTTON_LABEL} transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0`,
  {
    variants: {
      variant: {
        default: `bg-primary text-primary-foreground ${CTA}`,
        outline: "border border-border bg-card text-foreground",
        secondary: "border border-border bg-card text-foreground",
        ghost: "text-foreground",
        link: "text-primary-text underline-offset-4 hover:underline",
        destructive: `bg-destructive text-destructive-foreground ${CTA}`,
      },
      /*
       * Every size keeps its 44 px box on touch and drops to the desktop scale
       * from `sm` up. `lg` is the largest control in the scale at 36 px — it is
       * a wider button, not a taller one.
       */
      size: {
        default: `${CONTROL_H} px-4`,
        sm: `${CONTROL_H_SM} px-3 text-micro`,
        lg: `${INPUT_H} px-6`,
        icon: ICON_BUTTON,
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, type, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  // A <button> inside a <form> submits by default; make the intent explicit.
  const typeAttr = asChild ? {} : { type: type ?? "button" };
  return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...typeAttr} {...props} />;
});
Button.displayName = "Button";

export { Button, buttonVariants };
