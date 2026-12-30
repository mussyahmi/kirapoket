"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface Release {
  version: string;
  dateRange: string;
  changes: { type: "feat" | "fix"; text: string }[];
}

// What's new, shown at /whats-new (/changelog redirects here, see firebase.json). Same shape as MariSolat's /apa-baru.
//
// ENTRY RULES (follow these when adding entries):
// • ONE VERSION PER DAY. From 0.22.0 on, every release on the same date shares
//   one version and one entry: the first ship of the day bumps the version,
//   later ships that day add to the same entry without bumping. If a later
//   ship that day is bigger (a feature after a fix), raise that day's number
//   (0.22.1 → 0.23.0) instead of adding a second one. Older history stays as
//   one summary entry per minor line ("0.21.x" with a date range). Phones
//   still see every deploy: the service worker is stamped per build.
// • NEWEST at index 0. The first entry is shown as Latest; nothing to flag.
// • Within `changes`: all `feat` first, then all `fix`. The page groups them
//   under New and Fixes. A version with only fixes is fine.
// • Combine related changes into one sentence; aim for 1 to 8 bullets.
// • NEVER include admin panel features — this page is public.
const releases: Release[] = [
  {
    version: "0.27.2",
    dateRange: "2026-12-31",
    changes: [
      {
        type: "fix",
        text: "The summary on Home now stays a plain white card even when you are short. The red amount, bar and \"over budget\" already say it.",
      },
      {
        type: "fix",
        text: "The sign-in page is tidier: four features instead of seven, the app preview sits right under the sign-in button on phones, and it stops changing tabs once you tap one. It now leads with what KiraPoket is for: budgeting from payday to payday.",
      },
    ],
  },
  {
    version: "0.27.1",
    dateRange: "2026-12-30",
    changes: [
      {
        type: "fix",
        text: "You can now open any transaction from the list with the keyboard: Tab to it and press Enter. Screen readers also name every text box, including the budget, settings and feedback ones.",
      },
      {
        type: "fix",
        text: "The Refresh button on the new version notice is now a rounded pill like the rest.",
      },
    ],
  },
  {
    version: "0.27.0",
    dateRange: "2026-12-29",
    changes: [
      {
        type: "feat",
        text: "A new header on your phone: the KiraPoket logo on the left, a light and dark switch and your Google photo on the right. Every page now opens with a clear title, with a ‹ Home link on pages you reach from Home, and a soft warm glow behind the top of every page. At the top of a page the header has no background at all, so the glow shows through.",
      },
      {
        type: "feat",
        text: "Tap your photo for a sheet with your name, your pages, feedback and Sign out. Give feedback and Buy me a coffee open on top of it with a cleaner look, and the sheet is still there when you close them.",
      },
      {
        type: "feat",
        text: "The bottom bar is now frosted glass, so the page shows softly through it as you scroll, with solid icons that are easier to spot at a glance.",
      },
      {
        type: "feat",
        text: "Paying a group from Due before payday now pays this month's amounts, the same total the card shows. Entries on instalments move on to next month. Pick In full to settle everything at once.",
      },
      {
        type: "feat",
        text: "Softer, rounder shapes on the website: pill buttons, filters and date fields, roomier cards with rounder corners, and dialogs to match. The summary on Home is now a plain white card like the rest, turning red only when you are short.",
      },
      {
        type: "fix",
        text: "Switching tabs on the website no longer reloads the whole app. Only the page changes, so the header and your data stay put and it feels much quicker.",
      },
      {
        type: "fix",
        text: "A Pay all now lists every item it paid in the transaction's details, with how much went to each, including instalments that move on to next month.",
      },
      {
        type: "fix",
        text: "Moving or spending exactly what an account holds no longer warns \"Short by RM0.00\". It now reads as empty, and the warning only shows when you would actually go below zero.",
      },
    ],
  },
  {
    version: "0.26.0",
    dateRange: "2026-12-28",
    changes: [
      {
        type: "fix",
        text: "Deleting a category item now checks every transaction ever logged on it, not only recent ones, so an item you used long ago can't be deleted while transactions still point at it",
      },
    ],
  },
  {
    version: "0.25.3",
    dateRange: "2026-12-27",
    changes: [
      {
        type: "fix",
        text: "Editing a debt with no monthly instalment now saves. Before, it showed an error asking you to check your connection, even though your connection was fine",
      },
      {
        type: "fix",
        text: "When a save fails, the message now asks you to check your connection only when that is the likely cause",
      },
    ],
  },
  {
    version: "0.25.2",
    dateRange: "2026-12-09",
    changes: [
      {
        type: "feat",
        text: "On Budget, \"1 more running low\" now opens to name the others and how much is left in each, and tapping one opens its details",
      },
      {
        type: "feat",
        text: "Budget is now in the profile menu on your phone, so you can open it even before you've set a budget, when Home has no Budget card yet",
      },
      {
        type: "fix",
        text: "A bill paid in full, like rent, no longer shows up as running low. An item nearly used up now shows amber in its details instead of green",
      },
      {
        type: "fix",
        text: "The Transactions tab is always open, even before you add an account. It no longer shows a lock for a moment while the app is loading",
      },
      {
        type: "fix",
        text: "Note suggestions now match what you're adding: income gets notes from income with the same source, and transfers from transfers, so a salary is no longer offered an expense note",
      },
      {
        type: "fix",
        text: "On Home, Set date on \"Cycle start not recorded\" now saves when you keep the suggested date, instead of doing nothing",
      },
      {
        type: "fix",
        text: "On iPhone, typing a note no longer hides the Note box under the keyboard; the form scrolls up so you can see what you type",
      },
      {
        type: "fix",
        text: "On your phone, Add on Accounts and Debts is now a + in the top bar, so your total shows first and Add stays in reach however long the list. Show archived on Categories moved to the bottom, as on Accounts",
      },
    ],
  },
  {
    version: "0.25.0",
    dateRange: "2026-12-07",
    changes: [
      {
        type: "feat",
        text: "Home now has a Budget card with the one item to watch, so you can see what's over or running low without leaving Home. On the website, View all opens Budget. On your phone, the bottom bar keeps to Home, Transactions and Debts, with Add in its own circle beside them",
      },
      {
        type: "feat",
        text: "The Accounts card on Home now says View all to open your accounts, instead of a small icon you had to guess at. Note suggestions in the add form wait until you've picked the amount, account and item, so they match what you're adding.",
      },
      {
        type: "fix",
        text: "On iPhone, the bottom bar no longer slips half off the screen when you come back to the app from the home screen",
      },
      {
        type: "fix",
        text: "The top bar no longer shows a line under it as you scroll.",
      },
    ],
  },
  {
    version: "0.24.0",
    dateRange: "2026-12-06",
    changes: [
      {
        type: "feat",
        text: "Transactions now starts with an answer. Filter to one category or search for an item, and a card shows what it cost you, how many times, and the average each time. With nothing filtered, your list starts right at the top. Recent days read Today and Yesterday. Debts now leads with how much you still have to pay and to whom, with what you're owed underneath. Budget now leads with the one item to watch: the one over budget or running low, or the closest to its limit",
      },
      {
        type: "feat",
        text: "Notes you write often are one tap away. Pick an item, and any note you've written for it twice or more shows under the note field; tap it to fill the note",
      },
      {
        type: "fix",
        text: "Home now leads with what you have left. The big number says \"Left this cycle\" (or \"Over this cycle\" when you've gone past), and under the bar the part left stands out while the part spent stays in the background. Budget and category details lead with what's left too: \"RM 309 left of RM 400\"",
      },
      {
        type: "fix",
        text: "Clearer words across the app. Delete asks about the exact thing (\"Delete Groceries?\") and says what happens to your balance. Error messages tell you whether anything was changed and what to do next. Debts say \"RM 500 left to pay\" instead of \"Remaining\"",
      },
      {
        type: "fix",
        text: "Calmer and tidier screens. While a page loads, its placeholder now has the same shape as what appears, and no longer flashes RM 0.00 or the wrong cycle dates. Animations are shorter and switch off when your phone is set to reduce motion, headings use normal sentence case, amounts are labelled RM, and a deleted account now shows as \"Unknown account\" instead of a dash",
      },
      {
        type: "fix",
        text: "On a phone, the website's header now has the light and dark switch in its menu, with Export beside Filters",
      },
    ],
  },
  {
    version: "0.23.0",
    dateRange: "2026-12-04",
    changes: [
      {
        type: "feat",
        text: "A new bottom bar on your phone. Every tab now has its name under its icon, and the add button sits on its own on the right, solid and easy to spot, where your thumb already rests. The bar stays put while you scroll, and the highlight slides across to the tab you tap, with a little stretch",
      },
      {
        type: "feat",
        text: "The bar at the top of the page now turns to frosted glass when you scroll, on every page including What's new and Privacy, so you can still see what is underneath, and goes back to plain when you are at the top",
      },
      {
        type: "fix",
        text: "Tapping a tab in the bottom bar while the page is still scrolling now opens it straight away. Before, the first tap only stopped the scroll and you had to tap again",
      },
      {
        type: "fix",
        text: "On the What's new and Privacy pages, the top bar no longer slides away as you scroll",
      },
      {
        type: "fix",
        text: "Drop-down lists, like the one for picking an account, are now frosted glass like every other menu, and stay easy to read over whatever is behind them",
      },
      {
        type: "fix",
        text: "Deleting a transaction is quicker. The confirm box closes as soon as you tap Delete, and a short message tells you it is gone, or that nothing was changed if it could not be deleted",
      },
      {
        type: "fix",
        text: "On your phone, an empty Transactions page or Recent list now points you to the + button to log your first one",
      },
    ],
  },
  {
    version: "0.22.3",
    dateRange: "2026-12-03",
    changes: [
      {
        type: "fix",
        text: "Account balances now stay right when KiraPoket is open in two places at once, say on your phone and your laptop. Before, saving, editing or deleting a transaction on one could quietly undo a balance change made on the other, so a balance drifted away from your transactions with nothing to show why",
      },
      {
        type: "fix",
        text: "The confirm step no longer says an account is short when money is going into it. A transfer or income into an account that is already below zero used to show \"Short by\" and \"Save anyway\", as if it were the problem rather than the fix",
      },
    ],
  },
  {
    version: "0.22.2",
    dateRange: "2026-12-02",
    changes: [
      {
        type: "feat",
        text: "On the Budget page, items you have spent to the last ringgit now fold away behind a tap, so each category shows what still has money in it. Anything over budget, or spent without a budget set, always stays in view",
      },
      {
        type: "fix",
        text: "If your salary day is the 29th, 30th or 31st, a cycle now falls back to the last day of a shorter month, the way Settings always said it would. Before, the cycle could run into the month after, so Home could show a cycle that had not started yet and leave the day's spending out of it, and two cycles could overlap and count the same transaction twice",
      },
      {
        type: "fix",
        text: "The comparison against your last cycle on Home, and the arrows that step back through earlier cycles, now land on the right cycle whatever your salary day is",
      },
      {
        type: "fix",
        text: "A bill paid partly with someone else's money now counts only your share towards it. Settle a RM100 bill with RM60 that was theirs and it shows RM60 still to pay, because that part is money you are holding for them rather than a bill you have met. Before, the bill read as fully paid while your budget counted only your RM40",
      },
    ],
  },
  {
    version: "0.22.1",
    dateRange: "2026-12-01",
    changes: [
      {
        type: "feat",
        text: "The front page now walks through the app itself. Home, Transactions, Budget and Debts each scroll past in turn, and you can tap any of them to jump straight to that one",
      },
      {
        type: "fix",
        text: "The Filters panel now labels each level of the category picker, Category, Subcategory and Item, the same way the add transaction form does",
      },
      {
        type: "fix",
        text: "If KiraPoket ever can't reach your data, it now says so plainly at the top of the screen and tells you nothing is lost, instead of showing an error that blamed your connection",
      },
    ],
  },
  {
    version: "0.22.0",
    dateRange: "2026-11-30",
    changes: [
      {
        type: "feat",
        text: "One payment can now be part your money and part someone else's. Pick Both under Whose money?, say how much was theirs, and it saves as a single transaction: the account goes down by the whole amount, only your part counts towards your spending and budgets, and the rest comes out of the money you are holding for others. Exported spreadsheets end with a Your Share column, so it adds up to what you actually spent. Before, a bill paid this way had to be logged twice",
      },
      {
        type: "feat",
        text: "Filtering your transactions has moved into one Filters panel, so the list starts near the top of the screen instead of under six controls. Pick a type, account, category, income source or whose money it was, search your notes, and the button tells you how many transactions will show before you close it. Whatever is filtering the list appears as a row of tags above it, each one a tap to remove",
      },
      {
        type: "feat",
        text: "Your transaction list now shows the total for whatever you are looking at: how many transactions, how much went out and how much came in. Filter to one category and last cycle, and that line is your answer",
      },
      {
        type: "feat",
        text: "Income can now be filtered by where it came from, earned, gift, borrowed and the rest, and expenses by whose money paid for them. Looking at money you are holding for others, one tap shows what you have spent from it",
      },
      {
        type: "feat",
        text: "The changelog is now What's new, with each version's changes split into New and Fixes and five versions a page, so the latest is never buried. It is also a card in Settings, not just the version number at the bottom",
      },
      {
        type: "fix",
        text: "Your filters now survive going back, refreshing the page and opening a link from your home screen, instead of resetting to this cycle",
      },
      {
        type: "fix",
        text: "Smaller touches: the page you are on in the sidebar is now a soft highlight rather than a second solid button under Add Transaction, Export shows its label on phones and says when it only exported a filtered list, the install steps in Settings line their icons up with the text, and the MariSolat icon is the current one",
      },
    ],
  },
  {
    version: "0.21.x",
    dateRange: "2026-11-28 – 2026-11-29",
    changes: [
      {
        type: "feat",
        text: "Categories can now be archived, the same way accounts can. An archived category drops out of the picker and the budget list, stops counting towards your budgets and stops falling due, while every past transaction keeps it, so your old reports and history read exactly as they did before. Archive a subcategory and everything inside it goes with it, and bringing it back restores exactly what was there rather than waking up the lot",
      },
      {
        type: "fix",
        text: "The Delete button no longer looks almost the same as an ordinary confirm button. The two were the same brightness and a few degrees apart in colour, so something permanent and something you could undo looked alike at a glance. In dark mode the Delete button also failed the contrast minimum for readable text, and now passes",
      },
      {
        type: "feat",
        text: "A line at the foot of your home screen now points at how to add KiraPoket to your home screen properly, so it gets its own icon and opens full screen with no browser bar. It was always possible and the instructions were always in Settings, but nothing told you they were there. The line disappears once you have installed it",
      },
      {
        type: "fix",
        text: "The Add button at the top of your transaction list is gone. Every screen size already had one: the sidebar on a computer, the button in the middle of the bar at the bottom of your phone, and the empty state when you have nothing logged yet",
      },
      {
        type: "fix",
        text: "Tapping an account, a category or a transaction now opens the same shape of panel every time. Each one had drifted into its own arrangement: Delete sat in a different place in all three, and on categories it was an unlabelled bin icon squeezed into a row of four. Delete is now always labelled and always in the same corner, set apart from the actions above it",
      },
    ],
  },
  {
    version: "0.20.x",
    dateRange: "2026-11-27 – 2026-11-27",
    changes: [
      {
        type: "feat",
        text: "Paid early? Your home screen now offers to start the new cycle from the day the money actually landed, so a salary that arrives on the 27th belongs to the cycle it pays for rather than the one that is closing. You can pick any date within a week of your usual payday, and KiraPoket tells you how many transactions would move between cycles before it changes anything",
      },
      {
        type: "feat",
        text: "Paying off several debts to one person at once now keeps a record of what it cleared. Open that payment weeks later and you see every item it settled, instead of a line saying you paid for four things with no way to tell which four",
      },
      {
        type: "feat",
        text: "Logging money you have to pay back now suggests the people you already owe, so it is a tap rather than a name typed slightly differently each time and split into two people on your Debts page",
      },
      {
        type: "feat",
        text: "Due before payday now adds up to a total, puts the biggest bills first and keeps the list to five with the rest a tap away, so payday morning starts with one figure instead of sixteen rows",
      },
      {
        type: "fix",
        text: "The small text buttons scattered through the app, the ones that say N more, Load more, or Save and Cancel on a budget row, are now a proper size to hit with a thumb. They were about a third of the size a phone needs",
      },
      {
        type: "fix",
        text: "The AI assistant is switched off for a short while so it can be worked on. Nothing on your side has changed, your saved conversations are still there, and it will come back on without you having to do anything",
      },
      {
        type: "fix",
        text: "The privacy policy now spells out exactly who can see your data, including us, and says plainly that your saved assistant conversations are readable only by you. That one is enforced by the database itself rather than promised: the rules give the developer no way to read them. If the policy changes again, a note on your home screen will tell you instead of leaving you to find out",
      },
    ],
  },
  {
    version: "0.19.x",
    dateRange: "2026-10-28 – 2026-11-26",
    changes: [
      {
        type: "feat",
        text: "Categories can now carry a due day for bills that come round every month, like a loan or a utility, and a new Due before payday card on your home screen lists everything still owing, with overdue items in red. KiraPoket works out whether each bill is paid, part paid or still owing from what you actually spend, so there is nothing to tick off. Tap anything on the card to settle it: a bill opens a new transaction with the category and the amount owing filled in, money you owe someone opens the pay form for that debt",
      },
      {
        type: "feat",
        text: "Debts repaid in fixed monthly amounts now show the instalment and how many payments are left, the due date moves on a month each time you pay, and the Pay button starts at the instalment rather than the whole balance. Owe one person for several things? Pay all of them at once and it records a single transaction instead of one per entry",
      },
      {
        type: "feat",
        text: "Logging income you borrowed or withdrew from savings can now record the debt at the same time, so money you have to put back doesn't get forgotten",
      },
      {
        type: "feat",
        text: "Adding a transaction now shows what it does to that category's budget, both as you type and on the confirmation step, the same way it already showed your account balance. It leads with how much is left rather than how much is spent, and waits until you have picked an item so it can no longer warn you about a category you are not filing the spend under",
      },
      {
        type: "feat",
        text: "An AI assistant you can chat with about your money. Ask whether you can afford something, where your spending went or what is due before payday, and it answers from your own budgets, bills and transactions, including what you have already spent today, and it says so plainly when money already due comes to more than you have free. Conversations are saved so you can pick one up later or delete them, and deleting your account deletes them too. The privacy policy spells out exactly what the assistant sends to Google and what it does not",
      },
      {
        type: "fix",
        text: "Filtering transactions by a top-level category like Needs now returns everything underneath it, instead of coming back empty, and the date picker no longer stretches past the edge of the screen on a phone",
      },
      {
        type: "fix",
        text: "The row menu is gone from the smallest categories, since tapping the row already offers the same things",
      },
    ],
  },
  {
    version: "0.18.x",
    dateRange: "2026-10-22 – 2026-10-27",
    changes: [
      {
        type: "feat",
        text: "Accounts can now be marked as money already set aside. Tick it on an envelope you fund each payday, like fuel or groceries, and the balance still counts towards your total but never counts as money that's free to spend",
      },
      {
        type: "fix",
        text: "Adding or editing a transaction now always takes you back to your transaction list, with the one you just saved highlighted",
      },
      {
        type: "fix",
        text: "The time field has moved into the date row as a single tap, which opens your phone's time picker straight away. The calendar and the time picker also close on their own once you move on",
      },
      {
        type: "fix",
        text: "Expenses now ask whose money you spent, with Mine or Someone else's side by side and a line explaining what each one does to your budgets",
      },
      {
        type: "fix",
        text: "Money you're holding for other people now stays on your home screen even after you've spent it all, and warns you when you've paid out more than you were given",
      },
    ],
  },
  {
    version: "0.17.x",
    dateRange: "2026-10-20 – 2026-10-21",
    changes: [
      {
        type: "feat",
        text: "Two more income sources: Gift, for duit raya, angpau and government aid, which counts as income; and Held for others, for money you're only looking after, like a group collection, which doesn't",
      },
      {
        type: "feat",
        text: "Paying for someone else no longer looks like your own spending. Tick \u201cpaid for someone else\u201d on an expense and it still moves your account balance but stays out of your spending totals and budgets",
      },
      {
        type: "feat",
        text: "Your home screen now shows what you're still holding for other people, so the money sitting in your account doesn't read as money you can spend",
      },
      {
        type: "fix",
        text: "Wording tidied across the whole app, from the home screen to the privacy policy, so it reads the way a person would write it",
      },
    ],
  },
  {
    version: "0.16.x",
    dateRange: "2026-10-08 – 2026-10-19",
    changes: [
      {
        type: "feat",
        text: "Income now asks where the money came from: Earned, Returned, Borrowed or Withdrawn. Only Earned counts towards your income, so a loan or a savings withdrawal no longer makes a cycle look better than it really was. It defaults to Earned, so logging your salary is exactly as quick as before. Income you logged earlier counts as Earned too; open any of it to pick a different source",
      },
      {
        type: "feat",
        text: "Your home screen shows borrowed money and savings withdrawals on their own line, separate from income, so you can see at a glance when a cycle was funded by borrowing rather than earning",
      },
      {
        type: "feat",
        text: "A transaction's source now shows everywhere you look at it: in the transaction details, in the confirm step before saving, in your PDF report and in your CSV export. Your report also lists borrowed money and savings withdrawals on their own line, same as the home screen",
      },
      {
        type: "fix",
        text: "Income is now counted the same way everywhere. Home, Budget, your PDF report and the assistant all use earned income only, so the figures finally agree with each other",
      },
    ],
  },
  {
    version: "0.15.x",
    dateRange: "2026-10-01 – 2026-10-07",
    changes: [
      {
        type: "feat",
        text: "Finished with an account but can't delete it because transactions are linked to it? You can now archive it instead. An archived account disappears from your account list, from every picker, and from your total balance, but all of its transactions stay exactly where they are. Find it under Archived at the bottom of the Accounts page and bring it back whenever you like",
      },
      {
        type: "fix",
        text: "The account pop-up is tidier. Transactions and Edit sit together at the top, with Archive and Delete kept quietly below them, and the \u201ccan't delete this account\u201d message now offers to archive it for you instead of leaving you stuck",
      },
    ],
  },
  {
    version: "0.14.x",
    dateRange: "2026-09-12 – 2026-09-30",
    changes: [
      {
        type: "feat",
        text: "The Budget page is easier to understand: plain wording throughout, tap any figure in the summary to see what it means, a “How it works” guide, step-by-step help to set your first budget, and it remembers whether you're looking at income received or expected",
      },
      {
        type: "feat",
        text: "Per-day budgets now repeat by weekday: pick Mon–Fri once and the days are counted again every cycle, so RM15 lunch on workdays stays right whether a cycle has 20 workdays or 23",
      },
      {
        type: "feat",
        text: "After you add or edit a transaction, the list scrolls to it and highlights it, even when it's backdated further down, and tells you if your filters are hiding it. At the start of a new cycle it now says nothing's logged yet, with a shortcut back to last cycle",
      },
      {
        type: "feat",
        text: "A new KiraPoket icon: a K on a spend meter, the same bar you see on the home screen. If you added KiraPoket to your iPhone home screen, remove it and add it again to see the new icon",
      },
      {
        type: "feat",
        text: "Find MariSolat, our prayer times app, under Settings → Other apps",
      },
      {
        type: "feat",
        text: "On a computer, there's now an Add Transaction button at the top of the sidebar, so you can log something from any page without hunting for it",
      },
      {
        type: "feat",
        text: "The transaction form now follows you down: pick an account and the category appears, pick a category and its subcategories do, all the way to the note, so you're not scrolling to find the next step",
      },
      {
        type: "fix",
        text: "The welcome screen now shows the same profile photo and name as Settings, instead of your Google ones, and your photo loads in smoothly instead of flicking through your Google photo and initials first",
      },
      {
        type: "fix",
        text: "Fixed an error that could appear when moving between pages, and the “Add to Home Screen” card on the welcome page now lines up with the cards above it",
      },
      {
        type: "fix",
        text: "Fixed a few display glitches: the QR codes in Buy Me a Coffee and the MariSolat icon in Settings show up again, and a long link saved on a category no longer stretches its details pop-up off the screen",
      },
    ],
  },
  {
    version: "0.13.x",
    dateRange: "2026-08-27 – 2026-09-11",
    changes: [
      {
        type: "feat",
        text: "The home screen now leads with what's left this cycle: one large figure, a meter showing how much of your income you've spent, and income and expenses side by side beneath it",
      },
      {
        type: "feat",
        text: "Adding a transaction is quicker: the date is now Today / Yesterday / Pick a date instead of a full calendar filling the form, so the amount and category are right where you need them",
      },
      {
        type: "feat",
        text: "KiraPoket tells you when something goes wrong: proper offline, error and page-not-found screens instead of a blank browser message, and a list that fails to load now says so rather than pretending you have nothing",
      },
      {
        type: "feat",
        text: "A visual refresh across every screen: consistent sizing, spacing and colour, a warmer palette, and a dark mode that's been checked properly for readability",
      },
      {
        type: "feat",
        text: "Pick a whole salary cycle on the Transactions page in one tap, this cycle, last cycle, the ones before it, or all time, instead of setting two dates by hand",
      },
      {
        type: "fix",
        text: "Much easier to use on a phone: every button, field and dropdown now meets the recommended touch size, tapping a field no longer zooms the page in on iPhone, and pinch-to-zoom still works when you want it",
      },
      {
        type: "fix",
        text: "Better for everyone: animations respect your device's reduced-motion setting, keyboard focus is always visible, and text contrast meets the accessibility standard throughout",
      },
      {
        type: "fix",
        text: 'Percentages no longer round away: the home and budget screens stop saying "0% left" while you still have money, and going over budget now says so plainly',
      },
      {
        type: "fix",
        text: "The monthly PDF report matches the app: a clearer summary at the top, warmer colours and more legible type",
      },
      {
        type: "fix",
        text: "No more getting stuck on a loading screen: if your data can't be reached, KiraPoket now tells you and offers a retry instead of spinning, and it refreshes itself when you come back to the app",
      },
      {
        type: "fix",
        text: "The bars top and bottom behave: the bottom bar switches tabs instantly, responds the moment you touch it and no longer drifts about while you scroll, and on iPhone the status bar at the top now follows your light or dark theme instead of staying black",
      },
    ],
  },
  {
    version: "0.12.x",
    dateRange: "2026-07-21 – 2026-08-26",
    changes: [
      {
        type: "feat",
        text: "Add a profile photo: upload your own picture (it's cropped square and kept small automatically) or keep your Google photo; change or remove it anytime from Settings → Edit profile, and tap any avatar to view it full-size",
      },
      {
        type: "feat",
        text: "Getting started is quicker: a starter Cash account is now created for you and setting a salary day is optional, so you can log your first expense straight away and fine-tune your pay cycle later",
      },
      {
        type: "feat",
        text: "Editing a transaction now slides up in the same quick bottom sheet as adding one, no full-page jump, and the form gently blurs behind the confirmation step so it's clear what you're reviewing",
      },
      {
        type: "feat",
        text: "A quick 👍 / 👎 check-in on the home screen lets you tell us how KiraPoket is working for you and what you'd like to see next",
      },
      {
        type: "fix",
        text: "Budget page reads clearer: unbudgeted spending stands out in orange, over-budget items in red, and fully-spent items no longer show a redundant 'RM 0.00 left'",
      },
      {
        type: "fix",
        text: "Recent Transactions now hides while you're browsing a past cycle, and the new/edit transaction sheet stays neatly centred on wider screens",
      },
      {
        type: "fix",
        text: 'Money Lent no longer offers a manual "Add item": those entries are created for you from the Debts page, so the two can\'t drift apart',
      },
    ],
  },
  {
    version: "0.11.x",
    dateRange: "2026-06-29 – 2026-07-21",
    changes: [
      {
        type: "feat",
        text: "Pull down from the top of any page to refresh your data: especially handy in the installed home-screen app, where the browser's own pull-to-refresh isn't available",
      },
      {
        type: "feat",
        text: "Confirm before saving: adding or editing a transaction now shows a summary, exactly how each account balance will change, and how it affects the category's budget for the cycle before you commit; can be turned off under Settings → Transactions",
      },
      {
        type: "feat",
        text: "The transactions list now opens scoped to your current salary cycle, with the From and To dates pre-filled; Clear filters resets back to that range",
      },
      {
        type: "feat",
        text: "AI Spending Insights is being replaced by a new AI Assistant you'll be able to chat with about your spending and budgets: coming soon",
      },
      {
        type: "fix",
        text: "Filtering transactions by an account now also shows transfers into that account, not just transfers out of it",
      },
      {
        type: "fix",
        text: 'PDF report no longer shows a negative "-RM0.00" remaining when a cycle breaks even, and the figure stays neutral instead of red',
      },
      {
        type: "fix",
        text: "Home dashboard no longer briefly flashes the wrong salary cycle while loading; the changelog now shows when it was last updated",
      },
      {
        type: "fix",
        text: "Removed the rarely-used Hide balance toggle from Settings",
      },
      {
        type: "fix",
        text: "Fixed the account-type dropdown opening hidden behind the account form, so you can now pick Cash, E-wallet, Credit card and the other types; also stopped the save-confirmation dialog from briefly flashing the balance change twice as it closes",
      },
    ],
  },
  {
    version: "0.10.x",
    dateRange: "2026-05-21 – 2026-06-29",
    changes: [
      {
        type: "feat",
        text: "Settled debts now grouped by person: same collapsible person-cards as outstanding debts; group totals show the original pre-settlement amount so the figure stays meaningful, and pagination counts people rather than entries so a single person's long history can't blow past the page size",
      },
      {
        type: "feat",
        text: "New transaction page: animated skeleton pills now show while Accounts and Categories load: replaces the empty row and the misleading 'No categories' message that briefly appeared before data arrived",
      },
      {
        type: "feat",
        text: "Liquid Glass bottom navigation: a cleaner icon-only bar with a central + button; it picks up colour from the content scrolling behind it, the active tab sits under a glass highlight that glides between tabs with a subtle liquid stretch, and the whole bar shrinks toward its centre as you scroll down and expands as you scroll up, with a light haptic tap on supported devices",
      },
      {
        type: "feat",
        text: "Quick-add bottom sheet: the nav's + button and the Add button on the Transactions page now slide the new-transaction form up as a bottom sheet with a sticky Add button, instead of opening a separate page; the nav tucks away while it's open",
      },
      {
        type: "feat",
        text: "Liquid Glass surfaces across dialogs, toasts, dropdown menus, and the quick-add sheet: a consistent translucent material with backdrop blur, saturation, and a lit top edge, matching the iOS 26 / macOS Tahoe design language",
      },
      {
        type: "feat",
        text: "Collapsible category breakdowns: Spending by Category on Home and By Category on Budget now fold up per top-level group (Needs / Wants / Savings); the largest group opens by default and your expand/collapse choices are remembered",
      },
      {
        type: "fix",
        text: "Transactions page header: Clear filters and Export buttons collapse to icon-only on mobile when filters are active so the primary Add button no longer gets cut off; full labels return on larger screens",
      },
      {
        type: "fix",
        text: "AI Insights return date pushed back to 29 June 2026",
      },
      {
        type: "fix",
        text: "Mobile header is now a solid bar that matches the page background and stays in place, replacing the translucent bar that hid on scroll",
      },
      {
        type: "fix",
        text: "Transactions tab stays accessible once you've logged at least one transaction, even if account or salary setup later looks incomplete",
      },
      {
        type: "fix",
        text: "Dialogs now sit above the header instead of slipping behind it: the Edit Item and other modals are no longer clipped by the top bar",
      },
      {
        type: "fix",
        text: "Date pickers fill their box cleanly: the empty area below the calendar grid now matches the picker's background instead of showing a darker band",
      },
    ],
  },
  {
    version: "0.9.x",
    dateRange: "2026-05-20 – 2026-05-21",
    changes: [
      {
        type: "feat",
        text: "PDF monthly report: generate a polished, paginated PDF for any salary cycle from the Report button beside the cycle dates on the home page; includes income/expenses/remaining summary, a spending split bar, a hierarchical category breakdown with cycle-over-cycle deltas, and a colour-coded transactions table with running header on continuation pages",
      },
      {
        type: "feat",
        text: "CSV transaction export: export the current filtered list from the transactions page; filename reflects the active date range when one is set, making it easy to tell multiple exports apart",
      },
      {
        type: "feat",
        text: "Previous-cycle comparison everywhere: the Summary card and every category row (L1, L2, L3) on the home page show the change vs the previous full cycle, colour-coded by direction; the same comparison appears in the PDF report",
      },
      {
        type: "feat",
        text: "Home dashboard refresh: pie chart replaced with a compact horizontal stacked bar (matching the PDF); Spending by Category now shows a 'vs previous full cycle' subtitle; amount and delta lay out as two right-aligned columns on wider screens",
      },
      {
        type: "feat",
        text: "Summary card polish: colour-coded top-bars per metric (green Income / red Expenses / blue Remaining) replace the vertical dividers; delta indicators now render with crisper arrow icons instead of Unicode characters; landing page demo updated to match",
      },
      {
        type: "fix",
        text: "Summary card: Remaining figure turns red when negative (was always blue): matches the PDF and gives a clear visual flag when a cycle runs into a deficit",
      },
      {
        type: "fix",
        text: "Spending by Category amounts now right-align flush across all three levels: fixed a subtle misalignment caused by negative-margin overflow on the row hover backgrounds",
      },
      {
        type: "fix",
        text: "Budget page: removed unnecessary horizontal padding on the Unallocated row",
      },
    ],
  },
  {
    version: "0.8.x",
    dateRange: "2026-05-04 – 2026-05-20",
    changes: [
      {
        type: "feat",
        text: "Partner view: invite your partner by email so they can see your finances in read-only mode, with each of your names shown on both sides; accept or decline the invite right from the app; pause and resume the view from Settings at any time",
      },
      {
        type: "feat",
        text: "Privacy Policy page: linked from the landing page footer, sign-in notice, and Settings; explains what data KiraPoket collects and how it's used",
      },
      {
        type: "feat",
        text: "Edit your display name from Settings: tap the pencil icon next to your name to update it; it is used in partner invites, the landing page and Settings, and the change syncs to your partner's view instantly; profile card shows a skeleton while loading",
      },
      {
        type: "feat",
        text: "Recent transactions on the home page and the full transactions list are now grouped by date: today's and yesterday's entries show as 'Today' and 'Yesterday' instead of the full date",
      },
      {
        type: "feat",
        text: "Support dialog on mobile: QR codes are now shown as a carousel with previous/next arrows and dot indicators instead of a cramped side-by-side layout",
      },
      {
        type: "feat",
        text: "Onboarding redesign: the Get Started card now focuses on one step at a time with a progress bar, a description, and a clear action button; completing each step shows a modal pointing you to the next one; finishing all steps shows a completion message",
      },
      {
        type: "feat",
        text: "Account balance protection: expenses and transfers are rejected before saving if they would make the account balance negative; the error message tells you exactly which account is short and by how much",
      },
      {
        type: "feat",
        text: "Budget summary redesigned: split into Allocation (budgeted, unbudgeted spending, over-budget spending, unallocated) and Actuals (spent, remaining, progress bar) sections; tapping Unbudgeted or Over-budget rows shows a short explanation inline; removed the copy-as-image and censor toggle",
      },
      {
        type: "feat",
        text: "Adding or editing a transaction now shows the selected account's balance and the projected balance after the change: the panel turns red and warns you if it would overdraw the account; works for expenses, income, and both accounts in a transfer",
      },
      {
        type: "fix",
        text: "iOS Add to Home Screen: navigating to other pages after a version update no longer shows stale content: the app now performs a proper full reload instead of a soft refresh",
      },
      {
        type: "fix",
        text: "Tapping a filtered-transactions link on the home page no longer merges with previously saved filter state; transaction subtitle now shows the note instead of the date",
      },
      {
        type: "fix",
        text: "Home dashboard summary: 'Savings' is now 'Remaining': the figure is income minus expenses for the cycle, not money you set aside",
      },
      {
        type: "fix",
        text: "Transaction filter state is no longer saved across sessions: filters now only restore when returning directly from the edit page, so visiting the list fresh always starts clean",
      },
      {
        type: "fix",
        text: "Transfer notes now appear in the recent transactions list on the home dashboard and in the full transactions list",
      },
      {
        type: "fix",
        text: "Delete account now works reliably: all your data is wiped and you are signed out immediately",
      },
      {
        type: "fix",
        text: "Account balances are now stored with exactly two decimal places: floating point drift from repeated transactions is eliminated",
      },
      {
        type: "fix",
        text: "Home and budget pages: tapping anywhere on a category row now navigates to transactions: the entire row is a tap target, not just the label text",
      },
    ],
  },
  {
    version: "0.7.x",
    dateRange: "2026-04-27 – 2026-05-04",
    changes: [
      {
        type: "feat",
        text: "Accounts: added Savings type (piggy bank icon, teal colour): great for Maybank Tabung, ASB, and other savings pockets",
      },
      {
        type: "feat",
        text: "Home page: tap any account row to jump straight to its filtered transaction list",
      },
      {
        type: "feat",
        text: "Budget page: tap an L3 category item to open a detail modal: budget, spent, note and links, with a Delete button; Edit opens the full edit form inline; Transactions navigates pre-filtered to that category and cycle",
      },
      {
        type: "feat",
        text: "AI spending insights on the budget page: personalised summary, do's, and don'ts powered by Gemini; factors in transaction notes for specific tips like 'car service' or 'birthday dinner'",
      },
      {
        type: "feat",
        text: "Insights are cached as one record per user and rate-limited to once per day: the refresh button shows exactly when it unlocks and stays disabled until your data changes",
      },
      {
        type: "feat",
        text: "Admin panel now shows each user's UID alongside their email",
      },
      {
        type: "feat",
        text: "Daily budget day-picker now has a Clear all button: deselect all chosen days in one tap",
      },
      {
        type: "feat",
        text: "Each salary cycle remembers its own start date: editing one cycle no longer overwrites another; removed the Early arrival buffer setting",
      },
      {
        type: "feat",
        text: "Cycle start banner on all cycles: tap Set date on any past cycle to correct it; cycle end adjusts to the day before the next cycle's start; home page remembers the last cycle you viewed",
      },
      {
        type: "feat",
        text: "Budget page improvements: spending progress bar, inline totals per L1 category, highlighted unallocated row (blue = surplus, red = overspent), and a shortcut to Categories",
      },
      {
        type: "feat",
        text: "Install App card in Settings: Android shows a native install button; iOS Safari shows the 3-step Add to Home Screen guide; card hides once the app is already installed",
      },
      {
        type: "feat",
        text: "Accounts: drag-to-reorder: grab the handle to rearrange; order persists and reflects in transaction form dropdowns and the home page list",
      },
      {
        type: "feat",
        text: "Accounts: colour-coded type icons: bank (blue), cash (green), e-wallet (purple), credit (orange); total balance card shows a proportional type breakdown bar",
      },
      {
        type: "feat",
        text: "Accounts: tap a row to see a detail sheet with balance, type, and quick actions: Transactions, Edit, Delete",
      },
      {
        type: "feat",
        text: "Home accounts section collapses to 4 items by default with an expand toggle; each row has a colour dot matching its account type",
      },
      {
        type: "feat",
        text: "Transaction detail modal redesigned: type icon in coloured header, amount in highlight block, compact Edit + Delete footer matching the account and category modals",
      },
      {
        type: "fix",
        text: "Prev/next cycle chevrons hidden when irrelevant; account balances hidden on past cycles to avoid confusion",
      },
      {
        type: "fix",
        text: "Reduced Firestore reads: transaction fetches are now capped at 500 most recent; profile saves no longer trigger an unnecessary re-read",
      },
      {
        type: "fix",
        text: "Debts: settling or paying a debt no longer wipes the note: partial updates now preserve all fields not included in the change",
      },
      {
        type: "fix",
        text: "Debts: payment transaction now inherits the debt note (e.g. 'gula cakery') instead of the generic 'Payment to [person]'",
      },
      {
        type: "fix",
        text: "Debts: editing a fully-paid debt (amount 0) no longer blocked: 0 is now a valid amount when editing",
      },
      {
        type: "fix",
        text: "AI Insights temporarily unavailable until 28 May 2026: a friendly message is shown with a Buy Me a Coffee button to help keep the feature running; skeleton no longer shows indefinitely when insights can't load",
      },
    ],
  },
  {
    version: "0.6.x",
    dateRange: "2026-04-17 – 2026-04-27",
    changes: [
      {
        type: "feat",
        text: "Visual revamp: warm coral accent replaces indigo throughout the app",
      },
      {
        type: "feat",
        text: "New typeface: Nunito: rounder and friendlier than Inter across all text",
      },
      {
        type: "feat",
        text: "Mobile bottom nav now shows text labels under each icon",
      },
      {
        type: "feat",
        text: "Mobile header and bottom nav use frosted glass (backdrop blur)",
      },
      {
        type: "feat",
        text: "KP logo badge added to mobile header and desktop sidebar",
      },
      {
        type: "feat",
        text: "Slightly more rounded corners across all cards and buttons",
      },
      {
        type: "feat",
        text: "Warm-tinted dark mode: replaces cold charcoal with brown-tinted dark backgrounds",
      },
    ],
  },
  {
    version: "0.5.x",
    dateRange: "2026-04-06 – 2026-04-16",
    changes: [
      {
        type: "feat",
        text: "Debts: link a transaction when adding a debt: pick an account and an income/expense is recorded automatically",
      },
      {
        type: "feat",
        text: 'Debts: Pay button on "I Owe" debts: record partial or full payments that flow to your account and reduce the balance',
      },
      {
        type: "feat",
        text: 'Debts: Collect button on "They Owe Me" debts: record money you received back into an account',
      },
      {
        type: "feat",
        text: "Debts: original amount shown as strikethrough when a debt has been partially paid",
      },
      {
        type: "feat",
        text: "Debts: quick-select chips for known person names when adding a new debt",
      },
      {
        type: "feat",
        text: "Debts: Record Transaction option in the ··· menu: for existing debts that have no linked transaction yet",
      },
      {
        type: "feat",
        text: "Two new protected default categories: Debt Repayment (under Needs) and Money Lent (under Savings): auto-added to existing accounts on next login, person names auto-added as items when a debt transaction is recorded",
      },
      {
        type: "feat",
        text: "App version shown at the bottom of the sidebar (desktop) and menu (mobile)",
      },
      {
        type: "feat",
        text: "Categories: tap a category item to see a Transactions button: jump straight to its filtered transaction list",
      },
      {
        type: "feat",
        text: "Accounts: deleting an account is blocked if transactions are linked to it: a link jumps straight to the filtered transaction list",
      },
      {
        type: "fix",
        text: "iOS: signing out then signing in no longer auto-selects the previous Google account: the account picker is always shown",
      },
      {
        type: "fix",
        text: "Give Feedback and Buy Me a Coffee now open reliably on mobile: tapping no longer does nothing",
      },
      {
        type: "fix",
        text: "Buy Me a Coffee dialog no longer closes when tapping its content on mobile",
      },
    ],
  },
  {
    version: "0.4.x",
    dateRange: "2026-03-30 – 2026-04-06",
    changes: [
      { type: "feat", text: "Changelog page: see what's new in KiraPoket, open without signing in and linked from the landing page footer" },
      {
        type: "feat",
        text: '"Add to Home Screen" prompt on the landing page: one tap to install on Android, guided steps for iOS Safari',
      },
      {
        type: "feat",
        text: "Transactions: filter by category: tap any L2 or L3 category name on the budget page to jump straight to its transactions",
      },
      {
        type: "feat",
        text: "Transactions: daily net total shown next to each date header: green for net income, red for net expense",
      },
      {
        type: "feat",
        text: "Transactions: delete button moved into the detail popup: no more accidental deletes from the list",
      },
      {
        type: "feat",
        text: "Transaction time is now shown on the home page and in the transaction detail popup",
      },
      {
        type: "feat",
        text: "Transactions sort by time within the same day: most recent first",
      },
      {
        type: "feat",
        text: "Transfer transactions now show a distinct icon on the home page",
      },
      {
        type: "feat",
        text: "Landing page mock dashboard improvements: Needs/Wants/Savings pie chart, cycle navigation arrows, and timestamps on transactions",
      },
      {
        type: "feat",
        text: "Home page spending breakdown: tap any category name to jump to its filtered transaction list",
      },
      {
        type: "feat",
        text: "Categories: deleting a subcategory is blocked if it still has items inside: clear the items first",
      },
      {
        type: "feat",
        text: "Categories: deleting an item is blocked if transactions are linked to it: a link jumps straight to the filtered transaction list",
      },
      {
        type: "feat",
        text: "Give Feedback and Buy Me a Coffee: accessible from the sidebar and mobile menu",
      },
      {
        type: "fix",
        text: '"New version available" now refreshes all open tabs, not just the one you tapped Refresh on',
      },
      {
        type: "fix",
        text: "Transaction list: tapping a row now shows full details (amount, date, account, subcategory, note) in a popup: edit button moved inside",
      },
      {
        type: "fix",
        text: '"View all" link on the home page now appears correctly in the top-right corner of the Recent Transactions section',
      },
      {
        type: "fix",
        text: "Installing to home screen now opens the app at the correct starting page",
      },
      {
        type: "fix",
        text: "Salary day selection now immediately reflects on the home page after tapping",
      },
      {
        type: "fix",
        text: "New accounts no longer end up with missing or incomplete default categories: any gaps are automatically filled in on the next login",
      },
    ],
  },
  {
    version: "0.3.x",
    dateRange: "2026-03-30",
    changes: [
      { type: "feat", text: "Grouped unsettled debts by person, each group sorted by date" },
      { type: "feat", text: "Welcome screen entrance animations" },
      {
        type: "fix",
        text: "Open-in-browser banner when launched inside Threads or Android webviews",
      },
      { type: "fix", text: "Landing page now shows instantly" },
      { type: "fix", text: "Debt cards no longer flicker on load" },
      { type: "fix", text: "Home screen loading flash is gone" },
      {
        type: "fix",
        text: "Home page skeletons look more accurate while data loads",
      },
    ],
  },
  {
    version: "0.2.x",
    dateRange: "2026-03-26 – 2026-03-30",
    changes: [
      {
        type: "feat",
        text: "Budget page: set spending targets per category and track progress",
      },
      {
        type: "feat",
        text: "PWA support: install to your home screen, works offline",
      },
      { type: "feat", text: "New version toast when an update is available" },
      {
        type: "feat",
        text: "Inline edit for forecast income items on budget page",
      },
      {
        type: "feat",
        text: "Copy budget as image, with a censor toggle before sharing",
      },
      {
        type: "feat",
        text: "Debt tracker: track money you owe and money owed to you, with optional due dates",
      },
      {
        type: "feat",
        text: "Bottom nav trimmed to 4 core pages; others moved to header menu",
      },
      {
        type: "feat",
        text: "Debt badge on nav when there are unsettled debts",
      },
      { type: "feat", text: "Add button moved to the page header" },
      {
        type: "feat",
        text: "Budget: strikethrough on categories with no remaining budget",
      },
      {
        type: "feat",
        text: "Budget: unbudgeted spending shows as its own row",
      },
      { type: "feat", text: "Budget: drag to reorder forecast income items" },
      {
        type: "feat",
        text: "Income transactions show their note as the title in the list",
      },
      {
        type: "feat",
        text: "Load more button on transactions and settled debts lists",
      },
      {
        type: "feat",
        text: "Spending by category shows full L1 → L2 → L3 hierarchy",
      },
      {
        type: "fix",
        text: "Transaction form dialogs are now scrollable on mobile",
      },
      {
        type: "fix",
        text: "Calendar date picker rebuilt with larger touch targets on mobile",
      },
      { type: "fix", text: "iOS auto-zoom on input tap is now prevented" },
      {
        type: "fix",
        text: "Spending chart labels moved to a legend below on small screens",
      },
      {
        type: "fix",
        text: "Editing a transaction no longer throws a Firestore error",
      },
      {
        type: "fix",
        text: '"Over budget" warning only appears on categories that actually have a budget set',
      },
    ],
  },
  {
    version: "0.1.x",
    dateRange: "2026-03-25",
    changes: [
      {
        type: "feat",
        text: "KiraPoket launched: personal expense tracker for your pocket",
      },
      { type: "feat", text: "Sign in with Google" },
      { type: "feat", text: "Income and expense transactions" },
      {
        type: "feat",
        text: "Accounts: bank, cash, e-wallet, credit, and more",
      },
      {
        type: "feat",
        text: "3-level categories (Needs / Wants / Savings → subcategory → item)",
      },
      { type: "feat", text: "Transfer transactions between accounts" },
      {
        type: "feat",
        text: "Salary cycle: all stats tied to your pay period",
      },
      { type: "feat", text: "Hide / show balance toggle" },
      { type: "feat", text: "Light and dark mode" },
    ],
  },
];

// ── What's new ─────────────────────────────────────────────────────────────
// Shared shape with MariSolat's /apa-baru (lib/changelog.ts + app/apa-baru):
// timeline, newest first, one card per release with New then Fixes, five
// releases a page with the page in the URL. Change one, change both.

const PER_PAGE = 5;
const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-11-30" → "30 November 2026". */
function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-11-28 – 2026-11-29" → "28 November – 29 November 2026"; "present" → "now". */
function fmtRange(range: string): string {
  const [from, to] = range.split(" – ");
  // A range that starts and ends on the same day is just that day.
  if (!to || to === from) return fmtDate(from);
  if (to === "present") return `${fmtDate(from)} – now`;
  // Same month: "28 – 29 November 2026", not the month twice.
  if (from.slice(0, 7) === to.slice(0, 7))
    return `${Number(from.slice(8))} – ${fmtDate(to)}`;
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const start = sameYear ? fmtDate(from).replace(/ \d{4}$/, "") : fmtDate(from);
  return `${start} – ${fmtDate(to)}`;
}

/** The release line ("0.22.x") the running app ("0.22.1") belongs to. */
const isRunning = (line: string) =>
  !!APP_VERSION && APP_VERSION.startsWith(line.replace(/x$/, ""));

const GROUPS: { type: "feat" | "fix"; label: string }[] = [
  { type: "feat", label: "New" },
  { type: "fix", label: "Fixes" },
];

export default function WhatsNewPage() {
  // useSearchParams needs a Suspense boundary on a statically built page.
  return (
    <Suspense>
      <WhatsNew />
    </Suspense>
  );
}

function WhatsNew() {
  const params = useSearchParams();
  const pages = Math.ceil(releases.length / PER_PAGE);
  const raw = Number(params.get("page") ?? "1");
  const page = Number.isInteger(raw) ? Math.min(Math.max(raw, 1), pages) : 1;
  const shown = releases.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  // A new page starts at the top, not wherever the last one was scrolled to.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [page]);

  // replaceState, not router.push: this page is prebuilt once for every
  // query string, so in production Next treats "/whats-new" from
  // "/whats-new?page=2" as the page already showing and does nothing.
  // Replace rather than push: paging is not navigation, so Back (the header
  // button or the phone's gesture) leaves What's new instead of stepping
  // back through every page you flicked past. The page stays in the URL for
  // refresh and sharing; useSearchParams picks the change up.
  const go = (p: number) =>
    window.history.replaceState(
      null,
      "",
      p === 1 ? "/whats-new" : `/whats-new?page=${p}`,
    );

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-8">
      <div>
        <h1 className="text-xl font-semibold">What&apos;s new</h1>
        <p className="text-sm text-muted-foreground">
          Changes in every version of KiraPoket, newest first.
        </p>
      </div>

      <ol className="relative space-y-8">
        <span
          aria-hidden
          className="absolute left-[7px] top-2 bottom-2 w-0.5 bg-border"
        />
        {shown.map((release) => {
          const first = release === releases[0];
          const running = !first && isRunning(release.version);
          return (
            <li key={release.version} className="relative pl-8">
              <span
                aria-hidden
                className={cn(
                  "absolute left-0 top-1 size-4 rounded-full border-4 border-background",
                  first ? "bg-primary" : "bg-muted-foreground/30",
                )}
              />
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tabular-nums">
                  v{release.version}
                </h2>
                {first && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    Latest
                  </span>
                )}
                {running && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                    Your version
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {fmtRange(release.dateRange)}
              </p>
              <Card className="mt-3 gap-4 p-5">
                {GROUPS.map(({ type, label }) => {
                  const items = release.changes.filter((c) => c.type === type);
                  if (items.length === 0) return null;
                  return (
                    <div key={type} className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {label}
                      </p>
                      <ul className="space-y-2">
                        {items.map((c, i) => (
                          <li
                            key={i}
                            className="flex gap-3 text-sm leading-relaxed"
                          >
                            <span
                              aria-hidden
                              className={cn(
                                "mt-2 size-1.5 shrink-0 rounded-full",
                                type === "feat"
                                  ? "bg-primary"
                                  : "bg-muted-foreground/50",
                              )}
                            />
                            {c.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </Card>
            </li>
          );
        })}
      </ol>

      {pages > 1 && (
        <nav
          aria-label="What's new pages"
          className="flex items-center justify-between gap-2 border-t border-border pt-4"
        >
          <button
            type="button"
            onClick={() => go(page - 1)}
            disabled={page === 1}
            className="inline-flex h-8 pointer-coarse:h-11 items-center gap-1 rounded-full px-3 text-sm font-medium transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-30"
          >
            <ChevronLeftIcon className="size-4" />
            Newer
          </button>
          <span className="text-sm text-muted-foreground tabular-nums">
            Page {page} of {pages}
          </span>
          <button
            type="button"
            onClick={() => go(page + 1)}
            disabled={page === pages}
            className="inline-flex h-8 pointer-coarse:h-11 items-center gap-1 rounded-full px-3 text-sm font-medium transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-30"
          >
            Older
            <ChevronRightIcon className="size-4" />
          </button>
        </nav>
      )}
    </div>
  );
}
