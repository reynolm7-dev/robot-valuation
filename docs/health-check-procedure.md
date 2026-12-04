# Health Check procedure, version 1 (Universal Robots and FANUC)

A Health Check is a remote review that one person can do from what the seller sends. Sellers should be able to gather everything in about 30 minutes. The public guide at `site/resources/health-checks.html` tells sellers what to send and how to film the video. This document is for the reviewer: what to ask for on each brand, what to check, and how to write up the result.

Status: written 4 December 2026 and **not yet tried on a real robot**. Before relying on it, try it on the first listed robot and correct the menu paths below against that controller.

## 1. What the seller sends

| Item | Universal Robots (CB3, e-Series) | FANUC (R-30iA, R-30iB, R-30iB Plus) |
|---|---|---|
| Run-test video | Guide on the public page. Move each joint from the Move tab, one at a time, then run any program. | Guide on the public page. Jog each axis in JOINT mode, one at a time, then run any program at reduced speed. |
| Logs | **Support file** on a USB stick (PolyScope 5.8 or later: Log tab, then save support file; PolyScope X: System Info). For older software, the `log_history.txt` file via UR's "magic file". | **Alarm history**: a photo or video of the alarm history screen (MENU, ALARM, HIST) scrolled to the oldest entry, and if possible a backup to USB that includes the error log file `ERRALL.LS`. |
| Data plate | Photos of the plate on the arm base and on the control box. | Photos of the plates on the arm and on the controller cabinet. |
| Hours | Photo of the robot statistics or hours screen if the software shows one. Otherwise the support file holds the arm's statistics. | Photo of the system timer screen under MENU, STATUS (total, servo-on and running time). |
| Software and options | Photo of the About screen: software version, serial number. | Photo of the version and installed options screen (MENU, STATUS, Version ID). |

Menu names differ between controller versions. If the seller can't find a screen, ask for a photo of the menu they see and guide them from that, or ask their integrator.

## 2. What the reviewer checks

Mark each line **Pass**, **Note** or **Missing**. A Note is anything a buyer should know before buying; it is not a failure.

1. **Identity.** The model and serial number on the plate match the listing, and the arm's and controller's serials belong together where the brand records that (UR: the support file names both; FANUC: the controller's robot serial setting).
2. **Age.** The year on the plate matches the year the robot is valued at. If not, re-run the valuation before listing.
3. **Hours.** The reading is plausible for the age: an arm used on two shifts runs about 4,000 hours a year, and the valuation assumes this. Readings far above that lower the value; readings far below are fine but should match the seller's story.
4. **Motion.** In the video, every axis moves smoothly through its full range with no hesitation, grinding, knocking, clicking or visible shaking. Listen near each joint.
5. **Alarms.** In the logs, look for repeated or recent:
   - servo, overcurrent or motor overheat alarms
   - encoder or pulse-coder alarms (FANUC "pulsecoder" alarms, UR joint encoder errors)
   - collision or protective-stop alarms in large numbers
   - over-travel alarms
   - backup-battery alarms (FANUC: the encoder batteries in the arm; a flat battery means remastering)
   - brake faults or joint position deviation (UR)
   One old alarm is normal. The same alarm repeating in the last months is a Note.
6. **Completeness.** The controller, teach pendant and arm-to-controller cables are shown and match. Missing pendant or cables is a Note with a cost.
7. **Software.** The version and installed options are recorded. Options a buyer might need (for example FANUC iRVision or PalletTool) are listed only if shown.

## 3. Result

- **Passed:** every line is Pass. The listing shows the full seal.
- **See notes:** at least one Note. The listing shows "see notes" and each Note is written on the listing in plain words.
- **Not done:** anything Missing that is needed for lines 1 to 5. The robot stays "coming soon" until it arrives.

Write the result on the one-page record below, save it with the listing, and send a copy to the seller. The privacy notice doesn't yet say how long Health Check videos and logs are kept. Suggested: keep them with the order (6 years) when the robot sells, and delete them 24 months after last contact when it doesn't, which matches the notice's existing periods. Add a line to `site/privacy.html` once decided. Videos may show people or a factory floor, so ask sellers to film with nobody in frame.

## 4. One-page record

```
ASSAY HEALTH CHECK                               Record no. ________
Robot: make ________ model ________ serial (arm) ________ (controller) ________
Year on plate ____   Hours ______ (source: screen / log)   Software ________
Seller ________   Listing ________   Reviewed by ________   Date ________

                       Result (Pass / Note / Missing)   Note for the listing
1 Identity             ____                              ______________________
2 Age                  ____                              ______________________
3 Hours                ____                              ______________________
4 Motion (video)       ____                              ______________________
5 Alarms (logs)        ____                              ______________________
6 Completeness         ____                              ______________________
7 Software, options    ____                              ______________________

Overall: Passed / See notes / Not done
What this check can't tell you: wear inside gearboxes, cable wear inside the arm,
hours the controller didn't record, and anything not shown in the video or logs.
```

## 5. Still to do

- Try it on one real Universal Robots arm and one FANUC arm (STA-31 listings), time how long the seller takes, and correct the menu paths.
- Add ABB and KUKA once the first listings for those brands arrive.
- Decide whether to add brand-specific steps to the public guide once the paths are confirmed.
