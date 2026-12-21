/* Halberd site shell, shared by every page: site root, small helpers, header with navigation, footer and theme switch.
   Load before the page's own script. */
(function () {
  const here = document.currentScript.src;
  const ROOT = new URL("../", here).href;                       // the site's home, wherever it is hosted
  const A = window.ASSAY = window.ASSAY || {};
  A.root = ROOT;
  A.url = p => new URL(p, ROOT).href;                           // a site path such as "shop/" -> absolute URL
  A.$ = id => document.getElementById(id);
  A.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  A.money = (v, cur) => new Intl.NumberFormat("en-IE", { style: "currency", currency: cur || "EUR", maximumFractionDigits: 0 }).format(v);
  A.num = v => Number(v).toLocaleString("en-IE");
  A.reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  A.param = k => new URLSearchParams(location.search).get(k);
  A.MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="currentColor" fill-rule="evenodd"><path d="M2.5 2.5H61.5V61.5H2.5ZM4.5 4.5V59.5H59.5V4.5Z"/><path d="M0 0h5.5v5.5h-5.5ZM1.85 1.85v1.8h1.8v-1.8Z"/><path d="M0 58.5h5.5v5.5h-5.5ZM1.85 60.35v1.8h1.8v-1.8Z"/><path d="M58.5 0h5.5v5.5h-5.5ZM60.35 1.85v1.8h1.8v-1.8Z"/><path d="M58.5 58.5h5.5v5.5h-5.5ZM60.35 60.35v1.8h1.8v-1.8Z"/><path transform="translate(19.05 9.8) scale(1.85)" d="M0 24V5L5 0H9L14 5V24H8V16.5H6V24ZM6 12.5H8V7L7 6L6 7Z"/></g></svg>';   // the square plate: seals, small sizes
  A.LOGO_PLATE = '<svg class="plate" viewBox="0 0 3779 666" aria-hidden="true"><g transform="scale(9.2569)"><mask id="hbMask"><path d="M4 4H60V31C60 50 47 62 32 70C17 62 4 50 4 31Z" fill="#fff"/><path d="M7.5 7.5H56.5V31C56.5 47.5 45 58 32 65.5C19 58 7.5 47.5 7.5 31Z" fill="none" stroke="#000" stroke-width="1.4"/><path d="M32 9L34.6 17H29.4Z" fill="#000"/><path d="M30.6 16.5H33.4V68H30.6Z" fill="#000"/><path d="M33.4 18.5L45 15C50.5 20.5 50.5 31.5 45 37L33.4 33.5Z" fill="#000"/><path d="M30.6 21L20 17.5L23.5 23.5L30.6 27Z" fill="#000"/><path d="M29.2 35.5H34.8V38H29.2Z" fill="#000"/></mask><path d="M4 4H60V31C60 50 47 62 32 70C17 62 4 50 4 31Z" class="crest" fill="currentColor" mask="url(#hbMask)"/></g><path transform="translate(752.1 -445.0)" d="M82 570 27 550V495Q44 493 67.5 490.5Q91 488 114.5 485.5Q138 483 155.5 481.5Q173 480 178 481Q187 484 195.5 492.5Q204 501 211.0 511.0Q218 521 219 526V1023L293 1043L265 1097Q249 1098 226.5 1101.0Q204 1104 182.5 1106.5Q161 1109 145.0 1110.5Q129 1112 124 1111Q116 1108 106.5 1099.5Q97 1091 90.5 1081.5Q84 1072 82 1067ZM415 570 365 550V495Q388 492 419.5 488.5Q451 485 477.5 482.5Q504 480 511 481Q520 484 529.0 492.5Q538 501 544.5 511.0Q551 521 552 526V1023L607 1042V1097Q590 1099 566.5 1102.0Q543 1105 519.5 1107.5Q496 1110 478.5 1111.0Q461 1112 457 1111Q448 1108 439.0 1099.0Q430 1090 423.5 1080.5Q417 1071 415 1067ZM270 753 437 745V831L270 823ZM285 493H317V986Q317 992 310.5 1007.5Q304 1023 293 1043H264V564Q264 555 270.5 535.5Q277 516 285 493ZM810 1111Q759 1111 726.5 1092.5Q694 1074 679.0 1042.0Q664 1010 664 971Q664 948 668.5 923.5Q673 899 684 875L796 921Q793 929 791.5 941.0Q790 953 790 964Q790 986 798.0 1002.0Q806 1018 829 1018Q836 1018 849.5 1012.5Q863 1007 880.0 997.5Q897 988 914 978V1034Q895 1048 872.0 1066.0Q849 1084 831.5 1097.5Q814 1111 810 1111ZM684 875 904 847V903L784 930ZM693 722 715 638Q747 636 780.0 634.5Q813 633 844.0 633.5Q875 634 901 638Q916 640 937.0 656.0Q958 672 978.5 695.0Q999 718 1012.5 741.0Q1026 764 1026 779V1024L1065 1039V1092Q1042 1096 1014.5 1100.5Q987 1105 965.0 1108.0Q943 1111 937 1111Q934 1111 925.0 1103.0Q916 1095 908.5 1086.0Q901 1077 901 1073V1037L896 1028V798Q896 768 886.5 755.5Q877 743 851 741Q834 740 808.5 740.0Q783 740 756.5 740.5Q730 741 708 742ZM1178 1111Q1174 1111 1164.0 1103.0Q1154 1095 1145.0 1085.5Q1136 1076 1136 1072V531L1096 517V464Q1096 464 1108.0 462.0Q1120 460 1138.5 457.0Q1157 454 1176.0 451.5Q1195 449 1209.5 447.0Q1224 445 1229 445Q1232 445 1240.5 453.0Q1249 461 1257.0 470.0Q1265 479 1265 483V1024L1303 1039V1091Q1303 1091 1286.0 1094.0Q1269 1097 1245.5 1100.5Q1222 1104 1202.0 1107.5Q1182 1111 1178 1111ZM1599 633Q1635 633 1665.5 647.5Q1696 662 1718.5 690.0Q1741 718 1753.5 759.0Q1766 800 1766 853Q1766 901 1758.5 942.5Q1751 984 1741 1006Q1732 1017 1708.5 1034.5Q1685 1052 1657.5 1069.5Q1630 1087 1606.5 1099.0Q1583 1111 1572 1111Q1567 1111 1542.5 1107.5Q1518 1104 1486.0 1099.0Q1454 1094 1424.5 1089.0Q1395 1084 1379 1080V531L1340 517V465Q1350 463 1370.0 459.5Q1390 456 1411.5 453.0Q1433 450 1450.0 448.0Q1467 446 1472 446Q1475 446 1484.0 453.5Q1493 461 1501.0 470.0Q1509 479 1509 483L1502 697L1508 699Q1524 687 1544.0 672.0Q1564 657 1580.0 645.0Q1596 633 1599 633ZM1578 728Q1575 728 1561.0 734.0Q1547 740 1532.0 747.0Q1517 754 1509 759V1017Q1523 1024 1541.0 1031.0Q1559 1038 1575.5 1041.5Q1592 1045 1599 1043Q1608 1039 1614.5 1021.0Q1621 1003 1624.5 965.0Q1628 927 1628 867Q1628 823 1620.0 792.0Q1612 761 1600.0 744.5Q1588 728 1578 728ZM1960 883Q1960 932 1972.0 961.5Q1984 991 2002.0 1004.0Q2020 1017 2036 1017Q2038 1017 2055.0 1016.0Q2072 1015 2096.0 1014.0Q2120 1013 2143.0 1012.0Q2166 1011 2180 1011V1066Q2165 1070 2140.0 1078.0Q2115 1086 2088.5 1093.0Q2062 1100 2040.5 1105.5Q2019 1111 2011 1111Q1957 1111 1915.0 1086.5Q1873 1062 1849.5 1014.0Q1826 966 1826 897Q1826 849 1833.5 806.0Q1841 763 1851 741Q1860 729 1883.5 711.0Q1907 693 1935.0 675.5Q1963 658 1987.0 645.5Q2011 633 2022 633Q2080 633 2118.5 653.0Q2157 673 2177.0 725.0Q2197 777 2195 876L1907 906V852L2068 824Q2068 769 2057.5 737.0Q2047 705 2020 702Q2014 701 2004.0 701.0Q1994 701 1987 704Q1976 711 1968.0 758.5Q1960 806 1960 883ZM2325 1111Q2322 1111 2311.5 1103.0Q2301 1095 2292.0 1085.5Q2283 1076 2283 1072V719L2244 706V653Q2244 653 2261.0 650.0Q2278 647 2301.0 643.5Q2324 640 2344.0 636.5Q2364 633 2369 633Q2372 633 2382.0 642.0Q2392 651 2400.5 660.5Q2409 670 2409 674L2408 717Q2420 703 2433.0 688.5Q2446 674 2458.5 661.5Q2471 649 2479.5 641.0Q2488 633 2490 633Q2507 633 2529.0 637.5Q2551 642 2561 646Q2563 652 2567.5 665.0Q2572 678 2572 689Q2572 694 2566.5 708.0Q2561 722 2554.0 736.5Q2547 751 2540.5 762.0Q2534 773 2531 773Q2528 771 2517.0 766.5Q2506 762 2493.5 757.5Q2481 753 2472 753Q2469 753 2461.5 755.0Q2454 757 2445.5 761.0Q2437 765 2428.0 768.5Q2419 772 2413 776V1015L2475 1033V1089Q2475 1089 2461.0 1091.0Q2447 1093 2426.5 1096.5Q2406 1100 2384.0 1103.5Q2362 1107 2345.5 1109.0Q2329 1111 2325 1111ZM2795 633Q2802 633 2819.5 635.5Q2837 638 2860 641V531L2821 517V464Q2821 464 2833.5 462.0Q2846 460 2865.0 457.0Q2884 454 2903.5 451.5Q2923 449 2937.5 447.0Q2952 445 2956 445Q2960 445 2968.5 453.0Q2977 461 2985.0 470.0Q2993 479 2993 483L2988 667V1025L3027 1039V1092Q3027 1092 3009.5 1094.5Q2992 1097 2968.0 1101.0Q2944 1105 2924.0 1108.0Q2904 1111 2900 1111Q2897 1111 2888.0 1103.0Q2879 1095 2871.0 1086.0Q2863 1077 2863 1073V1043Q2848 1054 2826.5 1070.0Q2805 1086 2788.5 1098.5Q2772 1111 2769 1111Q2720 1111 2682.0 1086.0Q2644 1061 2622.5 1013.0Q2601 965 2601 896Q2601 846 2608.5 803.5Q2616 761 2626 738Q2635 727 2658.5 710.0Q2682 693 2709.0 675.0Q2736 657 2760.0 645.0Q2784 633 2795 633ZM2769 701Q2760 704 2753.0 723.5Q2746 743 2742.5 781.5Q2739 820 2739 882Q2739 925 2747.0 955.0Q2755 985 2766.5 1001.0Q2778 1017 2789 1017Q2792 1017 2803.0 1012.0Q2814 1007 2826.5 1001.5Q2839 996 2848.5 991.0Q2858 986 2858 986V728Q2847 723 2828.5 716.0Q2810 709 2793.0 703.5Q2776 698 2769 701Z" fill="currentColor"/></svg>';   // the Halberd crest and wordmark: header and footer

  A.LOGO = '<span class="lockup"><svg class="lk-mark" viewBox="0 0 64 72" aria-hidden="true"><g class="b"><path d="M32 3L35 13H29Z"/><rect x="30.8" y="12" width="2.4" height="57"/><path d="M33.2 15L40.5 12.8C47.5 15.5 51.5 20.5 51.5 26C51.5 31.5 47.5 36.5 40.5 39.2L33.2 37Z"/><path d="M30.8 19L19.5 15.2L23.5 22.5L30.8 26Z"/></g><g class="g"><rect x="29.4" y="40" width="5.2" height="2.6"/><rect x="29.4" y="66" width="5.2" height="3"/></g></svg><b>Halberd</b></span>';
  const page = document.body.dataset.page || "";
  const NAV = [["flow", "#flow", "How it works"], ["fleet", "#fleet", "Robots"], ["connect", "#connect", "Connections"], ["demo", "app/?demo=1#/agent", "Demo"], ["trial", "#trial", "Free trial"], ["app", "app/", "Sign in"]];
  const e = A.esc;

  /* Header */
  const head = document.createElement("header");
  head.className = "bar";
  head.innerHTML = `<a class="skip" href="#main">Skip to content</a><div class="wrap">
    <a class="logo" href="${A.url("")}" aria-label="Halberd home">${A.LOGO}</a>
    <nav class="nav" id="siteNav" aria-label="Main">${NAV.map(([k, p, t]) => `<a href="${A.url(p)}"${k === page ? ' aria-current="page"' : ""}>${e(t)}</a>`).join("")}</nav>
    <div class="barTools">
      <button class="themeBtn" id="themeBtn" type="button">Dark</button>
      <button class="menuBtn" id="menuBtn" type="button" aria-expanded="false" aria-controls="siteNav">Menu</button>
    </div></div>`;
  document.body.prepend(head);
  A.$("menuBtn").addEventListener("click", () => { const o = head.classList.toggle("open"); A.$("menuBtn").setAttribute("aria-expanded", o); A.$("menuBtn").textContent = o ? "Close" : "Menu"; });

  /* Theme switch: Vault (dark) and Porcelain (light), remembered on this device */
  const btn = A.$("themeBtn"), root = document.documentElement;
  const label = () => { const light = root.dataset.theme !== "vault"; btn.textContent = light ? "Dark" : "Light"; btn.setAttribute("aria-label", light ? "Switch to the dark theme" : "Switch to the light theme"); };
  btn.addEventListener("click", () => { root.dataset.theme = root.dataset.theme === "vault" ? "porcelain" : "vault"; try { localStorage.setItem("assay-theme", root.dataset.theme); } catch (x) {} label(); });
  label();

  /* Footer */
  if (!document.body.hasAttribute("data-nofoot")) {
    const foot = document.createElement("footer");
    foot.className = "sitefoot";
    foot.innerHTML = `<div class="wrap"><div class="cols">
      <div class="brandcol"><a class="logo" href="${A.url("")}" aria-label="Halberd home">${A.LOGO}</a>
        <p>Weekly health reports for the robots already in your factory.</p></div>
      <div><h2>Monitoring</h2><ul><li><a href="${A.url("#flow")}">How it works</a></li><li><a href="${A.url("monitoring/sample-report.html")}">Sample report</a></li><li><a href="${A.url("#trial")}">Free trial</a></li></ul></div>
      <div><h2>Company</h2><ul><li><a href="${A.url("terms.html")}">Terms</a></li><li><a href="${A.url("privacy.html")}">Privacy</a></li></ul></div>
    </div>
    <p class="fine">© ${new Date().getFullYear()} Halberd, Dublin, Ireland.
      <span>Health reports compare a robot with its own baseline and point to where to look. They are not a safety function or an engineering inspection, and they do not replace the maintenance the manufacturer recommends.</span></p></div>`;
    document.body.append(foot);
  }

})();
