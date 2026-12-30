package my.kirapoket.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.derivedStateOf
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import my.kirapoket.app.ui.BottomBarHeight
import my.kirapoket.app.ui.BottomBarInset
import my.kirapoket.app.ui.GlassBottomBar
import my.kirapoket.app.ui.glassSource
import my.kirapoket.app.ui.rememberGlassBackdrop
import my.kirapoket.app.ui.GlassSnackbar
import my.kirapoket.app.ui.GlassTab
import my.kirapoket.app.ui.GlassTopBar
import my.kirapoket.app.ui.TopBarHeight
import my.kirapoket.app.ui.BackLink
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import my.kirapoket.app.ui.drawPageWash
import my.kirapoket.app.ui.pageWash
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import my.kirapoket.core.TxType
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.app.expense.AddExpenseScreen
import my.kirapoket.app.expense.AddExpenseViewModel
import my.kirapoket.app.transactions.TransactionsScreen
import my.kirapoket.app.transactions.AllTimeScope
import my.kirapoket.app.transactions.ScopeKind
import my.kirapoket.app.transactions.loadAllTimeScope
import my.kirapoket.app.data.FirestoreRepository
import my.kirapoket.app.data.KiraData
import my.kirapoket.core.Transaction
import my.kirapoket.R
import my.kirapoket.app.auth.AuthState
import my.kirapoket.app.account.AccountLook
import my.kirapoket.app.auth.AuthViewModel
import my.kirapoket.app.auth.SignInScreen
import my.kirapoket.app.accounts.AccountsScreen
import my.kirapoket.app.budget.BudgetScreen
import my.kirapoket.app.categories.CategoriesScreen
import my.kirapoket.app.debts.DebtsScreen
import my.kirapoket.app.home.HomeScreen
import my.kirapoket.app.home.HomeViewModel
import my.kirapoket.app.widget.WidgetSnapshot
import my.kirapoket.app.widget.WidgetStore

/**
 * Routes on the session, and nothing else.
 *
 * Three states, and the third is the one that matters: until Firebase has
 * said whether a session was restored, this shows a spinner rather than the
 * sign-in screen. Treating "no answer yet" as "signed out" would flash a
 * login screen at someone who is already signed in.
 *
 * Once signed in it hands off to the dashboard, which reads the user's real
 * data and computes every figure through `:core`.
 */
class MainActivity : ComponentActivity() {
    /**
     * The widget's + asked for the add form. Read from the launching intent
     * only on a fresh start, so rotating does not open the form again, and
     * from [onNewIntent] when the app was already running.
     */
    private var addRequested by mutableStateOf(false)

    /** The header's light/dark switch, kept on this phone ([ThemeStore]). */
    private var themeChoice by mutableStateOf(ThemeChoice.SYSTEM)

    override fun onCreate(savedInstanceState: Bundle?) {
        // Drawn behind the status and navigation bars, as Android 15 does on
        // its own. Below 15 the theme's grey status bar (#757575) otherwise
        // sat over the glass header, in light and dark alike.
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) addRequested = intent.wantsAdd()
        themeChoice = ThemeStore.read(this)
        setContent {
            val systemDark = isSystemInDarkTheme()
            val dark = when (themeChoice) {
                ThemeChoice.SYSTEM -> systemDark
                ThemeChoice.LIGHT -> false
                ThemeChoice.DARK -> true
            }
            // The status and navigation bar icons follow the app's own light
            // or dark, not the phone's, and again whenever the switch flips
            // it: the activity is not recreated for an in-app change. As
            // MariSolat's Kerangka does.
            LaunchedEffect(dark) {
                val style = if (dark) {
                    SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                } else {
                    SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
                }
                enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
            }
            KiraPoketTheme(dark = dark) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    val onTheme: (Boolean) -> Unit = { wantDark ->
                        val choice = if (wantDark) ThemeChoice.DARK else ThemeChoice.LIGHT
                        ThemeStore.write(this@MainActivity, choice)
                        themeChoice = choice
                    }
                    // A debug build's demo mode: made-up data, no sign-in.
                    // Always null in release (src/release/.../Demo.kt).
                    val demo = remember { demoData(intent) }
                    if (demo != null) {
                        SignedIn(
                            uid = DEMO_SESSION.uid,
                            session = DEMO_SESSION,
                            onSignOut = {},
                            addRequested = addRequested,
                            onAddHandled = { addRequested = false },
                            dark = dark,
                            onTheme = onTheme,
                            demo = demo,
                        )
                        return@Surface
                    }
                    val viewModel: AuthViewModel = viewModel()
                    val state by viewModel.state.collectAsStateWithLifecycle()
                    val busy by viewModel.busy.collectAsStateWithLifecycle()
                    val error by viewModel.error.collectAsStateWithLifecycle()

                    when (val session = state) {
                        AuthState.Loading -> SplashScreen()

                        AuthState.SignedOut -> {
                            // Whoever holds the phone next sees no figures on
                            // the home screen. Any way out counts, not only
                            // the menu's Sign out.
                            val context = LocalContext.current
                            LaunchedEffect(Unit) { WidgetStore.clear(context) }
                            SignInScreen(
                                // The Activity, not the application context:
                                // Credential Manager puts UI on screen.
                                onSignIn = { viewModel.signIn(this@MainActivity) },
                                busy = busy,
                                error = error,
                            )
                        }

                        is AuthState.SignedIn -> SignedIn(
                            uid = session.uid,
                            session = session,
                            onSignOut = viewModel::signOut,
                            addRequested = addRequested,
                            onAddHandled = { addRequested = false },
                            dark = dark,
                            onTheme = onTheme,
                        )
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.wantsAdd()) addRequested = true
    }

    private fun Intent.wantsAdd() = getBooleanExtra(EXTRA_ADD, false)

    companion object {
        /** The widget's +: open straight into the add form. */
        const val ACTION_ADD = "my.kirapoket.action.ADD"
        const val EXTRA_ADD = "my.kirapoket.extra.ADD"
    }
}

/**
 * The signed-in app: Home and Transactions behind a bottom bar (the web's
 * first two destinations), with the expense form over either.
 *
 * Two tabs and a form do not justify a navigation library yet; state does.
 * The form gets a fresh view model each time it opens (keyed on [opened]),
 * so a cancelled half-filled form never comes back.
 */
@Composable
private fun SignedIn(
    uid: String,
    session: AuthState.SignedIn,
    onSignOut: () -> Unit,
    addRequested: Boolean = false,
    onAddHandled: () -> Unit = {},
    dark: Boolean = false,
    onTheme: (dark: Boolean) -> Unit = {},
    demo: KiraData? = null,
) {
    val repository: KiraData = remember { demo ?: FirestoreRepository() }
    val home: HomeViewModel = viewModel(factory = viewModelFactory { initializer { HomeViewModel(repository) } })
    val homeState by home.state.collectAsStateWithLifecycle()

    // Keyed on the uid so switching account reloads, and only on the uid so
    // a recomposition does not spend reads re-fetching what is already shown.
    LaunchedEffect(uid) { home.load(uid) }

    var tab by rememberSaveable { mutableStateOf(Tab.HOME) }
    // Budget and Accounts are pages opened from Home's cards, not tabs: Back
    // returns to Home, and tapping any tab closes them.
    var page by rememberSaveable { mutableStateOf<Page?>(null) }
    BackHandler(enabled = page != null) { page = null }
    // The "‹ Home" link above an inner page's title, and Back, do the same.
    val backHome = BackLink("Home") { page = null }
    var formOpen by rememberSaveable { mutableStateOf(false) }
    // The id, not the row: an id survives rotation, and the row is looked up
    // again from what Home holds.
    var editingId by rememberSaveable { mutableStateOf<String?>(null) }
    var opened by rememberSaveable { mutableIntStateOf(0) }
    val snackbar = remember { SnackbarHostState() }
    var notice by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(notice) {
        notice?.let {
            snackbar.showSnackbar(it)
            notice = null
        }
    }

    val data = homeState.data
    val cycle = homeState.cycle

    // One category's transactions from all time, opened from Categories. Home
    // holds two cycles only, so this list is read on its own; `allTimeLoad`
    // reads it again after an edit or delete from it.
    // "category:<id>" or "account:<id>", a string so it survives rotation.
    var allTimeKey by rememberSaveable { mutableStateOf<String?>(null) }
    var allTimeLoad by remember { mutableIntStateOf(0) }
    var allTimeOrigin by rememberSaveable { mutableStateOf<Page?>(null) }
    var allTime by remember { mutableStateOf<AllTimeScope?>(null) }
    LaunchedEffect(allTimeKey, allTimeLoad, uid) {
        val key = allTimeKey ?: run { allTime = null; return@LaunchedEffect }
        val kind = if (key.startsWith("account:")) ScopeKind.ACCOUNT else ScopeKind.CATEGORY
        val id = key.substringAfter(':')
        allTime = AllTimeScope(kind, id, allTime?.takeIf { it.kind == kind && it.id == id }?.transactions)
        val loaded = loadAllTimeScope(kind, id) {
            if (kind == ScopeKind.ACCOUNT) repository.loadAccountTransactions(uid, id)
            else repository.loadCategoryTransactions(uid, id)
        }
        if (allTimeKey == key) allTime = loaded
    }
    // An all-time list goes back to the page it was opened from, by its
    // link or by Back, as the website's browser back does.
    val allTimeFrom = allTimeKey?.let { allTimeOrigin }
    val backFromAllTime: () -> Unit = {
        val from = allTimeFrom
        allTimeKey = null
        tab = Tab.HOME
        page = from
    }
    BackHandler(enabled = page == null && tab == Tab.TRANSACTIONS && allTimeFrom != null, onBack = backFromAllTime)

    // The widget's +, once there is something to add it to: the same three
    // steps as the bottom bar's +.
    LaunchedEffect(addRequested, data != null) {
        if (addRequested && data != null) {
            editingId = null
            opened += 1
            formOpen = true
            onAddHandled()
        }
    }

    // The home-screen widget's snapshot: the summary card's own figure, for
    // the current cycle only. A cycle stepped back to is not what is left.
    val context = LocalContext.current
    LaunchedEffect(homeState.figures.remaining, cycle, homeState.offset, homeState.loading) {
        // Demo figures stay off the home screen, as on iOS.
        if (demo == null && !homeState.loading && cycle != null && homeState.offset == 0) {
            WidgetStore.write(
                context,
                WidgetSnapshot(left = homeState.figures.remaining, cycle = cycle, writtenAt = System.currentTimeMillis()),
            )
        }
    }

    // What the glass (bars, menu, messages) blurs: the screen's content.
    val hazeState = rememberHazeState()
    val glassBackdrop = rememberGlassBackdrop()

    if (formOpen && data != null && cycle != null) {
        // Either cycle: Transactions can open a row from last cycle too.
        val before = editingId?.let { id ->
            (data.transactions + homeState.prevTransactions + allTime?.transactions.orEmpty()).firstOrNull { it.id == id }
        }
        val form: AddExpenseViewModel = viewModel(
            key = "expense-form-$opened",
            factory = viewModelFactory {
                initializer { AddExpenseViewModel(
                    uid = uid,
                    data = data,
                    cycle = cycle,
                    editing = before,
                    noteHistory = homeState.prevTransactions,
                    repository = repository,
                ) }
            },
        )
        val formState by form.form.collectAsStateWithLifecycle()
        LaunchedEffect(formState.outcome) {
            val outcome = formState.outcome ?: return@LaunchedEffect
            formState.saved?.let { after ->
                if (before != null) home.recordEdited(before, after) else home.recordAdded(after)
            }
            notice = when (outcome) {
                is SaveOutcome.Saved -> when {
                    before != null -> "Changes saved."
                    formState.saved?.type == TxType.INCOME -> "Income saved."
                    formState.saved?.type == TxType.TRANSFER -> "Transfer saved."
                    else -> "Expense saved."
                }
                // Said plainly: it is on the phone, not yet on the server, and
                // the website will not show it until it is.
                is SaveOutcome.Queued -> "Saved on this phone. It will sync when you're back online."
            }
            formOpen = false
            editingId = null
            if (allTimeKey != null) allTimeLoad += 1
        }
        AddExpenseScreen(
            viewModel = form,
            onClose = {
                formOpen = false
                editingId = null
            },
        )
    } else {
        // The glass bars float over the content, which runs underneath them
        // edge to edge as their source, as on iOS.
        val homeScroll = rememberScrollState()
        val listState = rememberLazyListState()
        val debtsState = rememberLazyListState()
        val budgetState = rememberLazyListState()
        val accountsState = rememberLazyListState()
        val categoriesState = rememberLazyListState()
        // How far the page has scrolled, for the wash, which scrolls away with
        // it. A lazy list past its first item is far enough to hide it.
        val washShift by remember {
            derivedStateOf {
                fun lazy(s: androidx.compose.foundation.lazy.LazyListState) =
                    if (s.firstVisibleItemIndex == 0) s.firstVisibleItemScrollOffset else Int.MAX_VALUE / 2
                when {
                    page == Page.BUDGET -> lazy(budgetState)
                    page == Page.ACCOUNTS -> lazy(accountsState)
                    page == Page.CATEGORIES -> lazy(categoriesState)
                    else -> when (tab) {
                        Tab.HOME -> homeScroll.value
                        Tab.TRANSACTIONS -> lazy(listState)
                        Tab.DEBTS -> lazy(debtsState)
                    }
                }
            }
        }
        val wash = pageWash()
        // Whether anything is under the header: it is glass only then.
        val scrolled by remember {
            derivedStateOf {
                when {
                    page == Page.BUDGET -> budgetState.firstVisibleItemIndex > 0 || budgetState.firstVisibleItemScrollOffset > 0
                    page == Page.ACCOUNTS -> accountsState.firstVisibleItemIndex > 0 || accountsState.firstVisibleItemScrollOffset > 0
                    page == Page.CATEGORIES -> categoriesState.firstVisibleItemIndex > 0 || categoriesState.firstVisibleItemScrollOffset > 0
                    else -> when (tab) {
                    Tab.HOME -> homeScroll.value > 0
                    Tab.TRANSACTIONS -> listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 0
                    Tab.DEBTS -> debtsState.firstVisibleItemIndex > 0 || debtsState.firstVisibleItemScrollOffset > 0
                    }
                }
            }
        }

        val barsTop = WindowInsets.statusBars.asPaddingValues().calculateTopPadding() + TopBarHeight
        val barsBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() +
            BottomBarHeight + BottomBarInset
        val bars = PaddingValues(top = barsTop, bottom = barsBottom)
        val pullState = rememberPullToRefreshState()

        Scaffold(
            snackbarHost = {
                SnackbarHost(snackbar, Modifier.padding(bottom = barsBottom)) { GlassSnackbar(it, hazeState) }
            },
            contentWindowInsets = WindowInsets(0),
        ) { padding ->
            // Zero (no Scaffold bars, no insets): the glass bars float over
            // the content instead. Applied so it stays right if that changes.
            Box(Modifier.fillMaxSize().padding(padding)) {
                // Pull down on either tab to read again from the server: the
                // one way to see what the website or another phone changed.
                // Never automatic: each read is every category again, against
                // a daily quota.
                PullToRefreshBox(
                    isRefreshing = homeState.refreshing,
                    onRefresh = { home.refresh(uid) { notice = it } },
                    state = pullState,
                    modifier = Modifier.fillMaxSize().hazeSource(hazeState).glassSource(glassBackdrop)
                        // Inside the glass source, so the header's frost carries it too.
                        .drawBehind { drawPageWash(wash, washShift.toFloat()) },
                    indicator = {
                        PullToRefreshDefaults.Indicator(
                            state = pullState,
                            isRefreshing = homeState.refreshing,
                            modifier = Modifier.align(Alignment.TopCenter).padding(top = barsTop),
                        )
                    },
                ) {
                    when {
                        page == Page.ACCOUNTS && data != null -> AccountsScreen(
                            uid = uid,
                            accounts = data.accounts,
                            activeAccounts = data.activeAccounts,
                            repository = repository,
                            back = backHome,
                            onSaved = { message ->
                                if (message.isNotBlank()) notice = message
                                home.refresh(uid) { notice = it }
                            },
                            onOpenTransactions = { id ->
                                page = null
                                tab = Tab.TRANSACTIONS
                                allTimeOrigin = Page.ACCOUNTS
                                allTimeKey = "account:$id"
                            },
                            listState = accountsState,
                            contentPadding = bars,
                        )
                        page == Page.CATEGORIES && data != null && cycle != null -> CategoriesScreen(
                            uid = uid,
                            data = data,
                            cycle = cycle,
                            repository = repository,
                            listState = categoriesState,
                            contentPadding = bars,
                            // Every write reads Home's data again: it is where
                            // this screen's categories come from.
                            onSaved = { message ->
                                if (message.isNotBlank()) notice = message
                                home.refresh(uid) { notice = it }
                            },
                            onOpenTransactions = { id ->
                                page = null
                                tab = Tab.TRANSACTIONS
                                allTimeOrigin = Page.CATEGORIES
                                allTimeKey = "category:$id"
                            },
                            back = backHome,
                        )
                        page == Page.BUDGET && data != null && cycle != null -> BudgetScreen(
                            uid = uid,
                            data = data,
                            cycle = cycle,
                            repository = repository,
                            onSaved = { message ->
                                if (message.isNotBlank()) notice = message
                                home.refresh(uid) { notice = it }
                            },
                            onForecastSaved = home::recordForecast,
                            onNotice = { notice = it },
                            onOpenTransactions = { id ->
                                page = null
                                tab = Tab.TRANSACTIONS
                                allTimeOrigin = Page.BUDGET
                                allTimeKey = "category:$id"
                            },
                            onOpenCategories = { page = Page.CATEGORIES },
                            listState = budgetState,
                            contentPadding = bars,
                            back = backHome,
                        )
                        tab == Tab.TRANSACTIONS && data != null && cycle != null -> TransactionsScreen(
                            data = data,
                            cycle = cycle,
                            prevTransactions = homeState.prevTransactions,
                            prevCycle = homeState.prevCycle,
                            listState = listState,
                            contentPadding = bars,
                            onEdit = { tx ->
                                editingId = tx.id
                                opened += 1
                                formOpen = true
                            },
                            allTime = allTime,
                            onClearAllTime = { allTimeKey = null },
                            back = allTimeFrom?.let { BackLink(it.label, backFromAllTime) },
                            onDelete = { tx ->
                                home.delete(uid, tx) { outcome ->
                                    if (allTimeKey != null) allTimeLoad += 1
                                    notice = when (outcome) {
                                        is SaveOutcome.Saved -> "Transaction deleted."
                                        is SaveOutcome.Queued -> "Deleted on this phone. It will sync when you're back online."
                                        null -> "Could not delete it. Nothing was changed; try again."
                                    }
                                }
                            },
                        )
                        tab == Tab.DEBTS && data != null -> DebtsScreen(
                            debts = data.debts,
                            listState = debtsState,
                            contentPadding = bars,
                        )
                        // Until Home has loaded, every tab shows Home's own loading
                        // and error states: the list has nothing of its own to show.
                        else -> HomeScreen(
                            state = homeState,
                            onRetry = { home.retry(uid) },
                            scrollState = homeScroll,
                            contentPadding = bars,
                            onViewAll = { tab = Tab.TRANSACTIONS },
                            onOpenBudget = { page = Page.BUDGET },
                            onOpenAccounts = { page = Page.ACCOUNTS },
                            onStepCycle = { by -> home.step(uid, by) { notice = it } },
                        )
                    }
                }
                GlassBottomBar(
                    tabs = Tab.entries.map { GlassTab(it.label, it.icon, it.selectedIcon) },
                    selected = tab.ordinal,
                    onSelect = {
                        page = null
                        allTimeKey = null
                        tab = Tab.entries[it]
                    },
                    // The one primary action, on both tabs, once there is
                    // something to add it to.
                    onAdd = if (data != null) {
                        {
                            editingId = null
                            opened += 1
                            formOpen = true
                        }
                    } else {
                        null
                    },
                    hazeState = hazeState,
                    backdrop = glassBackdrop,
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
                GlassTopBar(
                    scrolled = scrolled,
                    hazeState = hazeState,
                    // A name or photo set on the website's Settings wins, as there.
                    look = AccountLook(
                        name = data?.profile?.displayName?.takeIf { it.isNotBlank() } ?: session.displayName,
                        email = session.email,
                        photo = data?.profile?.customPhotoUrl ?: session.photoUrl,
                    ),
                    dark = dark,
                    onTheme = onTheme,
                    // The logo is Home, from anywhere, as the bottom bar's Home tab.
                    onLogo = {
                        page = null
                        allTimeKey = null
                        tab = Tab.HOME
                    },
                    onSignOut = onSignOut,
                    // Opened over Home, as from its cards, so Back lands there.
                    onAccounts = { allTimeKey = null; tab = Tab.HOME; page = Page.ACCOUNTS },
                    onBudget = { allTimeKey = null; tab = Tab.HOME; page = Page.BUDGET },
                    onCategories = { allTimeKey = null; tab = Tab.HOME; page = Page.CATEGORIES },
                    // Last, so it draws over the content that scrolls under it.
                    modifier = Modifier.align(Alignment.TopCenter),
                )
            }
        }
    }
}

private val DEMO_SESSION = AuthState.SignedIn(uid = "demo", displayName = "Demo", email = null, photoUrl = null)

// Solid tab icons, as MariSolat's bar (DESIGN.md); the same glyphs as the
// web (TabIcons.tsx) and iOS. Selected is carried by colour and the label's weight.
private enum class Tab(val label: String, val icon: Int, val selectedIcon: Int = icon) {
    HOME("Home", R.drawable.ic_tab_home_solid),
    TRANSACTIONS("Transactions", R.drawable.ic_tab_transactions_solid),
    DEBTS("Debts", R.drawable.ic_tab_debts_solid),
}

@Composable
private fun SplashScreen(modifier: Modifier = Modifier) {
    Box(modifier = modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator()
    }
}

/** A page opened over Home from one of its cards. */
private enum class Page(val label: String) { BUDGET("Budget"), ACCOUNTS("Accounts"), CATEGORIES("Categories") }
