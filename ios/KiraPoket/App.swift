import SwiftUI

@main
struct KiraPoketApp: App {
    var body: some Scene {
        WindowGroup {
            ZStack {
                KiraTheme.color("background").ignoresSafeArea()
                KiraCard {
                    KiraCardTitle("KiraPoket")
                    Text("Nunito, from the web's tokens.").font(KiraTheme.font("sm"))
                        .foregroundStyle(KiraTheme.color("muted-foreground"))
                }
                .padding(KiraTheme.spacing.lg)
            }
        }
    }
}
