<script>
  /**
   * Study Hub Brand Mark — minimalist graduation cap with indigo tassel.
   */
  export let size = 24;
</script>

<span class="sh-mark" style={`width:${size}px;height:${size}px;`} aria-hidden="true">
  <svg viewBox="0 0 1024 1024" width={size} height={size} fill="none">
    <!-- Cap skull base -->
    <path
      d="M 328 552 L 328 650 C 328 700, 410 734, 512 734 C 614 734, 696 700, 696 650 L 696 552 L 530 628 C 518 634, 506 634, 494 628 Z"
      fill="#dcd9d1"
    />
    <!-- Top mortarboard diamond -->
    <path
      d="M 496 308 C 506 303, 518 303, 528 308 L 802 434 C 819 442, 819 466, 802 474 L 528 600 C 518 605, 506 605, 496 600 L 222 474 C 205 466, 205 442, 222 434 Z"
      fill="#fcfbf8"
    />
    <!-- Indigo tassel cord -->
    <path
      d="M 512 454 L 734 454 C 758 454, 766 466, 766 490 L 766 606"
      fill="none"
      stroke="#6366f1"
      stroke-width="26"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <!-- Center button -->
    <circle cx="512" cy="454" r="24" fill="#6366f1" />
    <!-- Tassel bell -->
    <path
      d="M 744 596 C 744 580, 754 572, 766 572 C 778 572, 788 580, 788 596 L 800 682 C 802 694, 792 704, 779 704 L 753 704 C 740 704, 730 694, 732 682 Z"
      fill="#6366f1"
    />
  </svg>
</span>

<style>
  .sh-mark {
    display: grid;
    place-items: center;
    flex: none;
    overflow: hidden;
    border-radius: 7px;
    background: linear-gradient(180deg, #252522 0%, #141412 100%);
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 0.12),
      0 1px 2px rgb(20 19 17 / 0.16);
    transition: transform 140ms var(--ease-out);
  }
</style>
