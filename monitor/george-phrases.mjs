// Things people type to George, and the question (or questions) that fit: `text | id[,id]`. null: nothing George should
// answer. Written before the patterns they test, by thinking of how a plant manager, a cell lead or a fitter would say it.
// george.test.mjs checks every line, and George's "Did you mean" looks here for the closest wording (closest() in george.mjs).
// When someone asks something George didn't understand, add the line here first, then widen a pattern in george.mjs.
export const PHRASES = `
morning! whats the story today | today
right george what am I walking into | today,first
is the line running | fleet
hows production | today,made
give me the numbers for yesterday | made
how many flanges did we get out yesterday | made
did we beat last week | changed,made
are we ahead or behind | made,output
are we going to make friday's delivery | orders
which orders are at risk | orders
is the pump housing job on schedule | orders
when does flange order 2214 finish | orders
cell 3 keeps tripping, why? | stops
cell 3 stopped again | stops
what caused the stops on cell 3 | stops
how often does cell 3 stop | stops
did anyone hit the e-stop | stops
has anyone been hurt | stops,null
what's broken | found,first,fleet
whats broken right now | found,first,fleet
anything I need to worry about | first,found
what would you look at if you were me | first
what's the biggest problem on the floor | first,found
which machine needs work most | first,maintenance
what's going on with the mill | problem,asset
the palletiser is acting up | asset,problem,stops
is the gripper on cell 1 ok | asset,problem
why is cell 1 flagged | problem
how bad is it on cell 2 | asset,problem,worth
when did cell 2 start getting worse | since
how much is cell 3 costing us | worth,asset
what does cell 1 cost to run | asset,cost
is cell 2 worth keeping | asset,worth,weakest
did replacing the regulator help | repair
what did we get back from the last repair | repair
who fixed cell 1 | person
who's looking after the conveyor | person
has anybody looked at cell 2 yet | person
what parts do I need to buy | spares
is there anything on the way out that I should stock | spares
how long will the elbow joint last | spares
what's the scrap like | quality
how many bad parts this week | quality
how much did the night shift make | shift,made
what did the last crew leave me | shift
what's my oee | define
explain utilisation to me | define
what counts as downtime | define,downtime
what do you mean by estimated | define
what's a baseline | define
what's the difference between red and amber | define
how much is electricity costing | power
are the robots using more power than before | power
when's the next service due | due
is anything overdue | due,first,orders
what should the maintenance lads do this week | maintenance,first
plan my maintenance | maintenance
where are we losing time | downtime
what's costing us the most time | downtime
how many hours did we lose last week | downtime
which robot is the worst | compare
which robot is my best performer | compare
are the robots earning their keep | weakest
would another robot help | invest
what's slowing the line down | invest,output
could we run faster | util10,invest
what happens if we run ten percent more | util10
show me cell 3 | go
open the palletiser | go
take me to cell 2 | go
turn cell 3 off | cannot
make cell 1 go faster | cannot
start the conveyor | cannot
reset the fault on cell 3 | cannot
can you order the gearbox for me | send
email this to my boss | send
can you explain that | null,define,help
how accurate are you | reads,sure
where did you get that number | reads
do you use chatgpt | who
who made you | who
what's the point of you | help,who
does this thing work with fanuc | null,help
what's 12 times 9 | null
who won the match | null
tell me a joke | null
what's the weather like | null
write me an email to the supplier | null
what is the tesla share price | null
how do I make a cake | null
how do I change a tyre | null
what time is it | null
when is lunch | null
I love you | null
you're useless | null
asdf qwer | null
can you book a holiday for me | send,null
what's the capital of france | null
how much is a new ur10 | null,invest
any craic? | today,found,first
hows she running | today,fleet
what did I miss overnight | today,shift,changed
where are we at against target | made,output
whats the count so far | made
are we going to hit the numbers this week | made,orders
how much stock did cell 2 get through this week | made
is the flange order going to make it | orders
whats due out this week | orders
can we take on another job | orders,invest
do I need to run overtime | orders
do we need to work saturday to finish the orders | orders
cell 1 seems slow | problem,asset
cell 1 is slower than it used to be | problem,asset
cell 2 is making a funny noise | problem,asset
the mill sounds rough | problem,asset
why does cell 2 shoulder run hot | problem,asset
show me what's wrong with cell 3 | problem
what would happen if cell 3 went down | worth,asset,problem
how long has cell 3 been like that | since
has this happened before on cell 3 | since,problem,asset
should I be worried about the conveyor | problem,asset,first
is it safe to keep running cell 3 | problem,asset,stops
how do I sort out cell 3 | todo
whats the fix for cell 1 | todo,problem
did maintenance do cell 1 yet | person,repair,asset
how much have you saved us | repair
what have we got out of halberd so far | repair,found,help
prove it's worth having | repair,found,null
which repairs worked | repair
list all the problems | found
show me everything thats open | found,first
how many alarms today | stops,found,faults
what alarms did the palletiser have | stops,problem,asset
which cell stops the most | stops,downtime,faults
why do we keep stopping | stops,downtime
what do our robots cost to run per hour | cost,unitcost
is robot 2 cheaper than robot 1 | cost,compare,null
rank the robots | compare
who is the slowest | compare,invest,line,null
how much time are we wasting | downtime
how much are stops costing us in euro | downtime
when should I service cell 2 | due
how many hours are on cell 1 | due,asset
what grease do I need | spares,null
is the gearbox on cell 2 going | problem,spares,asset
whats wearing out | spares
which joint is worst on cell 2 | problem,spares,asset
is the vacuum ok on the packing robot | null,asset,found,problem
whats our yield | quality
how many rejects did we have yesterday | quality
who signed off last night | shift,person
how did the early shift do | shift
what is mtbf | define
whats the diff between a protective stop and a safeguard stop | define,stops
what does on watch mean | define
how do you calculate oee | define
is 71% oee good | define
what is a good oee | define
how do you know its broken | reads,sure
are you guessing | sure,reads
is this live | reads
how old is this data | reads
when did you last read the robots | reads,fleet
can you switch on cell 2 | cannot
drop the speed on cell 3 | cannot
put cell 1 in manual | cannot
make me a task for cell 3 | task
assign this to maintenance | task
send me a report | send
has the weekly report gone out | send
did you send the report | send
email the weekly report to the boss | send
can you email me a report every week | send
print the weekly report | report
can I have a report for the owner | report
where is the pilot report | report
where do we sign off what was normal | report
set a reminder | null
what is the meaning of life | null
do you like football | null
play some music | null
who is the president of ireland | null
how tall is everest | null
translate hello into french | null
what should I have for dinner | null
whats the best robot to buy | null,invest,compare
mantainance due? | maintenance,due
whts the ouput todya | made
wich robts are ofline | fleet
paletiser problm | problem,asset,found
utilistaion | define
spair parts | spares
cell3 | asset
Cell 03 | asset
cell-3 status | asset
the deburring robot | asset
deburr | asset
all good? | today,fleet,first
status | today,fleet
orders | orders
quality | quality,define
energy | power,define
stops | stops
problems | found
downtime | downtime,define
hello there, how are things on the floor | today
what's the plan for today | first,today
where do I need to be this morning | first
who needs me | first
what's hurting us | first,found,downtime
what jobs are open | first,found,task
has anything gone wrong since yesterday | found,changed,first
what went wrong last night | shift,found
is there any bad news | found,today,first
is there any good news | repair,today,found
how many have we done today | made
how many units came off the line | made
production so far | made
today's parts | made
parts per hour? | made,define
what's the rate at the moment | made,define
will we get flange order 2214 out by friday | orders
is there time for a rush job | orders
when will all the orders be done | orders
who's waiting on us | orders
what's wrong with the gripper | problem,asset,found
cell 1 gripper | problem,asset
why is the shoulder current up on cell 2 | problem
cell 2 shoulder | problem,asset
what does shoulder joint current mean | define,null
how serious is cell 2 | asset,problem,sure
can cell 2 wait until the weekend | problem,todo,asset
what do I tell maintenance about cell 3 | todo,problem
when was cell 3 last looked at | person,repair,due,asset
what did maintenance do on cell 1 | repair,person
was replacing the regulator worth the money | repair
is cell 1 better now | repair,asset,problem
did it get better after the repair | repair
what's the damage in euro | downtime,worth,cost
how much are we down in money | downtime
where's the money going | cost,downtime
is it worth fixing cell 2 | worth
what would I save if I fixed cell 3 | worth
how many times did cell 3 stop this week | stops
what time does cell 3 usually stop | stops
is somebody walking into the cell | stops
why did the program stop | stops
which robot is stopped right now | fleet
is cell 1 on | fleet,asset
are any robots disconnected | fleet
when did we last hear from cell 2 | asset,reads
which joint is wearing | spares
how long has the gearbox got | spares
do I have to order anything this month | spares,orders
what's the lead time on a gearbox | spares
how many good parts did we sign off | quality,shift
are we making scrap | quality
what is our first pass yield | quality,define
is quality getting worse | quality,changed
how did today compare to last week | changed,today,made
is this week better or worse | changed
what's trending the wrong way | unusual,found,changed
what should I tell my boss | today,found,help
give me something for the monday meeting | today,changed,null
summarise the week | today,changed
does cell 1 cost more than cell 2 | asset,cost,compare
what do the robots cost per month | cost
which robot should I replace | weakest,compare,cost
can I trust that figure | reads
how do you work that out | reads,define
do you learn | who,reads,help
can you make mistakes | who,reads,sure
can you stop a robot in an emergency | cannot
who's George | who
can you talk to cell 3 | cannot,asset
do you control anything | cannot,who
go to the orders page | go,orders
open the floor map | null,go
what's 5 plus 5 | null
tell me about yourself | who
who's your favourite footballer | null
is it going to rain | null
can I get a coffee | null
what's your opinion on brexit | null
buy me a new car | send,null
how do I program a ur5 | null,help
what is a cobot | null,define
what do I need to know | first,today
is the factory ok | today,fleet,first
did we have a good night | shift,today
how was yesterday | today,made
what's our output like | made,today,define
how close are we to target | made
will I hit my number | made,orders
are we short on anything | null,orders,spares,made
is the housing order late | orders
what's next on the schedule | orders,first
what's the state of the lathe | asset
how healthy is cell 2 | asset,problem
anything up with the mill | problem,asset
tell me what's happening with cell 3 | problem,asset
give me the details on cell 3 | asset,problem
how bad are the stops on cell 3 | stops,worth,problem
what's making cell 3 stop | stops,problem
where's the emergency stop being pressed | stops
who's been stopping the robots | stops,person
what should the fitter bring | todo,spares,first
what do we do about the palletiser alarms | todo
does the elbow need replacing | spares
how many weeks before cell 2 fails | spares,problem,since
who's doing the shoulder job | person,found
is the regulator still holding | repair
what did fixing the gripper get us | repair
did halberd catch anything this month | found
show me the wins | repair,found,today
what are robots costing me | cost
how much does stopping cost | downtime
what's an hour of downtime worth | downtime,worth,define
which line needs help | line,first
where would a new arm go | invest
what's the weakest link | invest,compare,weakest
how much scrap yesterday | quality
did anybody sign off the shift | shift
can you explain oee | define
availability? | define
what's act now | define
what's a finding | define
is the energy bill up | power
how many kwh per part | power,define
how do I read this page | null,help
who do I call | null,help
how do I add a robot | null,help,invest
change my password | null
log me out | null
what's the best pizza in town | null
who won the election | null
write a poem about robots | null
how old are you | null,who,reads
do you have feelings | null,who
what's the square root of 144 | null
is it lunch yet | null
speed up the line | cannot
can you turn the robots back on | cannot
acknowledge the alarm on the palletiser | cannot,problem,asset,found
order me a gripper | send
remind me tomorrow | send
whats teh problm with cel 3 | problem
what's stopping us hitting the number today | target
why are we short today | target,output
why can't we make the plan today | target
what's holding us back from today's target | target,invest
are we going to miss today's number | target,made,orders
what's in the way of today's target | target
what did you find in the way of problems | found
can you email me the pilot report | send
will we get there today | target,made,orders
what do we need to do to hit target today | target,made,first
why are we not going to hit the target | target
which machine costs the most | cost
what's eating our money | cost,downtime,improve
which robots are losing us money | cost,weakest,downtime
where is the money going | cost,downtime
what's our most expensive machine | cost
what should I run tomorrow | tomorrow
what are we making tomorrow | tomorrow
what job goes on next | tomorrow
what's up next on the line | tomorrow
what order do we run the jobs in | tomorrow,orders
what should the morning shift make | tomorrow
plan tomorrow for me | tomorrow
what should be on the line on Monday | tomorrow
which order should we start next | tomorrow
have we got enough steel for next week | materials
will we run out of material | materials
do we have stock for the orders | materials
how much material is left | materials
are we short of anything for next week's orders | materials,orders
what materials do we need | materials
do I need to order more bar | materials,spares
when does the next delivery of material come | materials
what's in the stores | materials
which equipment is due maintenance | maintenance,due
what needs servicing | maintenance,due
what needs fixing | first,maintenance,found
which machine needs a mechanic | first,maintenance,found
what should the fitter do this week | first,maintenance
where would a spare robot help most | allocate,invest
which robots have nothing to do | allocate,fleet
can I move a robot to another cell | allocate,cannot
where should the idle robots go | allocate
who has spare capacity | allocate
which robot could take on more work | allocate
how do I use the robots better | allocate,improve
where should I put the spare cobot | allocate,invest
which line makes the most money | profit
what's our most profitable product | profit
which parts make us money | profit
what's the margin on each order | profit
are we making a profit | profit
which customer is worth the most | profit
how do we make more money | improve
what would make the biggest difference | improve,first
how can I improve the factory | improve
how much labour did the robots save | saved
what have the robots saved us this week | saved
are the robots saving us money | saved
what is our net saving | saved
how much money are the robots saving | saved
what are the robots worth to us in wages | saved
how many hours of work did the robots save | saved
where can we save | improve
what should we change | improve,first
how do I cut costs | improve,cost
what's the best thing to do to earn more | improve
where are we losing the most | downtime,improve,cost
how can we get more out of the robots | improve,invest,allocate
what's keeping us from today's numbers | target
what is between us and the target | target
why won't we make target | target
how far off target are we | target,made
which robot is the biggest drain on money | cost,weakest,improve,downtime
what are the robots costing us | cost
which kit is costing us the most | cost
what do I put on the machines tomorrow morning | tomorrow
what should we be making next week | tomorrow
give me tomorrow's schedule | tomorrow
what do we start with tomorrow | tomorrow
which job first tomorrow | tomorrow,first
what's the running order | tomorrow,orders
is there enough aluminium | materials
do we need to order material | materials
how's our stock looking | materials
what are we low on | materials,spares
have the castings arrived | materials
what's due for maintenance | maintenance,due
what should maintenance do first | maintenance,first
where can I use a robot better | allocate
which cells have capacity | allocate,invest
what could cell 1 be doing instead | allocate,asset
which product makes the most profit | profit
what do we earn per part | profit,unitcost
which line pays best | profit
is line A worth running | profit,line,asset
which jobs are worth doing | profit
what would you change | improve,first,todo
how do we increase output | improve,invest
what's the quickest way to save money | improve
how could we be more profitable | improve
where's the waste | improve,downtime
how do we get costs down | improve,cost
how are we getting on this morning | today,made
what needs sorting before lunch | first
which robot should I worry about | first,compare,found
anything come up overnight | found,today,shift,first
how did nights get on | shift
is cell 1 behaving | asset
what's cell 3 doing | asset,problem
is the gripper on cell 1 still slow | problem,asset,repair
did the regulator sort it | repair
was it worth changing the regulator | repair
how many did we knock out today | made
where are we for the week | made,today
will bearing caps make it for Friday | orders
what's going to be late | orders
can we take another order | orders
what are we running tomorrow | tomorrow
which part do we do first in the morning | tomorrow,first
got enough material for the big order | materials
do we need to buy castings | materials
what's due a grease | due,maintenance,spares
when's cell 2 getting serviced | due
what do I need to order in | spares,materials
how long before that shoulder goes | spares,since
what are we losing to stoppages | downtime
how much has downtime cost us | downtime
are the robots paying for themselves | weakest,profit
what does a part cost us | unitcost
is the lathe pulling its weight | asset,underused
could we get another robot in | invest,allocate
where's the pinch point | invest
who's looking at the palletiser | person
has anyone had a look at cell 3 | person
are we wasting power | power,downtime
how do you work out uptime | define
what's a protective stop | define
did anyone get near the robot | stops
why's it red | problem,define
where do I sign off the shift | shift
what can we do to make more | improve,invest
which jobs make us the most | profit
which robot gives the best return | weakest
which robot earns its keep the most | weakest
what's our best performing investment | weakest
which cobot paid off best | weakest
which robot is making us the most money | weakest,profit
which robots are underused | underused
are any of the robots sitting idle | underused,allocate,fleet
which cells aren't pulling their weight | underused,compare
how well are the robots used | underused
is cell 1 being used enough | underused
why did downtime go up this week | downtime
what's behind the extra downtime | downtime
why are the robots standing so much | downtime
what is causing the lost hours | downtime
why was there more waiting this week | downtime
why did output drop yesterday | output
why was tuesday so bad | output
what went wrong yesterday | output
why did we make less on monday | output
how come yesterday was slow | output
what would another robot do for us | invest
what if we put a second robot on cell 1 | invest
how much extra would one more robot make | invest
would an extra arm speed up the line | invest
if we buy another cobot what do we gain | invest
what would we get out of a second robot | invest
what is on hold | records
which orders are on quality hold | records
anything on hold at the moment | records
why is that batch on hold | records
which quotes are waiting for approval | records
what quotes went out last week | records
did they accept our quotation | records
is the drawing for the bracket approved | records
which revision are we making valve bodies to | records
who can run the lathe | records
who is trained on cell 2 | records
who knows how to set up the mill | records
whose training runs out soon | records
who is our biggest customer | records
what does our biggest customer have on order | records
what step is the order at | records
which step is the flange order on | records
what is holding cell 1 up | problem,stops,asset,target
who should fix cell 3 | person,problem
are customer orders going to be late | orders
`.trim().split('\n').map(l => { const [text, ids] = l.split(' | '); return { text, ids: ids.split(',') }; });
