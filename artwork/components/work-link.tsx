import * as React from "react";
import { Button } from "./button";

// Static adaptation of Magic UI's Interactive Hover Button. The real label
// remains in the accessibility tree when the decorative copy fades into view.
export function WorkLink() {
  const label = "Explore my work";

  return (
    <Button asChild size="lg" className="primary-link interactive-work-link">
      <a href="#selected">
        <span className="work-link-face">
          <span className="work-link-dot" aria-hidden="true" />
          <span className="work-link-label">{label}</span>
        </span>
        <span className="work-link-reveal" aria-hidden="true">
          {label}<span className="work-link-arrow">↓</span>
        </span>
      </a>
    </Button>
  );
}
