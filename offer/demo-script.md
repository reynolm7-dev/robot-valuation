# Demo script: five minutes, one problem

For a factory owner or manager, on a laptop, ending on the free trial. The demo is simulated data: say so once, early.
The built-in tour (`site/app/tour.js`) follows the same path, so change both together.

## Before you start
- Open the home page in one tab.
- Open `app/?demo=1&fresh#/overview` once, then close it. It puts the demo back to its first state in that browser. Without
  it, a repair you approved last time stays approved and Cell 3 is no longer in the list.
- Read the figures on the screen that day. They move with the calendar, so none are written here. The home page's
  example is fixed, so its number of stops can differ from the demo's. If they ask, the demo's week runs up to today.

## The walkthrough

| Time | Do | Say |
|---|---|---|
| 0:00 | Stay at the top of the home page. Let them read the headline. | "This robot kept stopping, and the same thing happened before every stop. Halberd joined that up and gave the team one job. Let me show you." |
| 0:30 | Press **Open the demo factory**. | "This is a simulated machine shop: three robot arms and the machines round them. Each mark needs someone. There is Cell 3, in red." |
| 1:00 | Under **Needs you**, press **Cell 3: deburr and pack**. | "It keeps stopping, and each time the current in the elbow jumps first. A person resets it and carries on, so nobody joins the stops up." |
| 1:45 | Press **Why**, then **Open the finding**. | "Here is the evidence, day by day. It's from the robot's own data, and it says what it can't tell." |
| 2:30 | Press **/**, type **Cell 3**, and open it. Choose **Record**, then **Faults and stops**, then **Watch** on the first stop. Press **Play**. | "This is the arm in the seconds before it stopped. Watch the elbow." |
| 3:15 | Go back to the Overview, press **Cell 3**, then **Say if it is a real problem**. Press **Yes, approve the repair**. | "Halberd suggests and your team decides. It only reads: it never sends the robot a command." |
| 4:00 | Press **/**, type **Reports**, and open it. Press **Pilot report**. | "After four weeks you get this: what was found, what was done and whether it held." |
| 4:30 | Stop clicking. | "Which robot of yours would you put this on first? The trial is four weeks on one robot, and it's free." |

## If they ask
- **"Is this a real factory?"** No. The data is simulated, and every page says so.
- **"Which robots?"** Universal Robots arms today. Mobile robots and humanoids are in development.
- **"Can it predict a breakdown?"** It shows changes worth looking at. It doesn't give failure dates.
- Prices, terms and other objections are in `call-script.html`.

## If something goes wrong
- The wrong page: press **/** and type **Overview**.
- Cell 3 isn't in the list: open the `&fresh` address above.
- No internet: show the saved sample report, so save it as a PDF beforehand.
