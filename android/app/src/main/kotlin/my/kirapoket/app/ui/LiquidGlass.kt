package my.kirapoket.app.ui

import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.draw.innerShadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp

/*
 * Liquid glass for the bottom bar, ported from MariSolat's BarKaca.kt
 * (`KapsulKaca`) so the two apps feel the same in the hand. It copies the
 * iPhone's iOS 26 tab bar: the content behind is blurred, saturated and, at
 * the capsule's edge, bent as if through thick glass, then a frosted fill,
 * a sheen, a specular rim and two soft shadows.
 *
 * Drawn here rather than by Haze: [glassSource] records the content into a
 * graphics layer, and [LiquidCapsule] draws that layer again where it sits,
 * through a RenderEffect:
 *  - API 33+: blur + edge lens (AGSL RuntimeShader) + saturation.
 *  - API 31-32: blur + saturation (frosted, no lens).
 *  - below 31: no RenderEffect, so a thicker fill only.
 */

/** The band at the edge that bends, and how far it pulls (MariSolat's: 16dp, 9dp). */
private val LensBand = 16.dp
private val LensPull = 9.dp
private val Blur = 10.dp
private const val Saturation = 1.7f

/** What the glass shows: the content recorded by [glassSource], and where it sits in the window. */
@Stable
class GlassBackdrop(internal val layer: GraphicsLayer) {
    internal var origin by mutableStateOf(Offset.Zero)
}

@Composable
fun rememberGlassBackdrop(): GlassBackdrop {
    val layer = rememberGraphicsLayer()
    return remember(layer) { GlassBackdrop(layer) }
}

/** Records this content so the glass can draw it again behind itself. */
fun Modifier.glassSource(backdrop: GlassBackdrop): Modifier =
    onGloballyPositioned { backdrop.origin = it.positionInWindow() }
        .drawWithContent {
            backdrop.layer.record { this@drawWithContent.drawContent() }
            drawLayer(backdrop.layer)
        }

/**
 * The edge lens: inside a band at the capsule's edge each pixel samples
 * further in, so content there looks magnified and bent, as thick glass.
 */
private const val AGSL_LENS = """
uniform shader content;
uniform float2 size;
uniform float band;
uniform float pull;

half4 main(float2 p) {
    float r = size.y * 0.5;
    float2 v = p - float2(clamp(p.x, r, size.x - r), r);
    float d = max(length(v), 0.001);
    float inside = r - d;
    if (inside > 0.0 && inside < band) {
        float k = 1.0 - inside / band;
        p -= (v / d) * (k * k * pull);
    }
    return content.eval(p);
}
"""

private fun saturate(amount: Float) = ColorMatrixColorFilter(ColorMatrix().apply { setSaturation(amount) })

@RequiresApi(Build.VERSION_CODES.S)
private fun frosted(blurPx: Float): RenderEffect = RenderEffect.createChainEffect(
    RenderEffect.createColorFilterEffect(saturate(Saturation)),
    RenderEffect.createBlurEffect(blurPx, blurPx, Shader.TileMode.CLAMP),
)

/** The lens shader, compiled once; a GPU that refuses it gets the frosted glass instead. */
private fun lensShader(): RuntimeShader? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) runCatching { RuntimeShader(AGSL_LENS) }.getOrNull() else null

/** The glass effect, kept per size: the shader isn't recompiled, the effect is rebuilt only on a new size. */
internal class GlassEffect(private val shader: RuntimeShader?, private val blurPx: Float, private val bandPx: Float, private val pullPx: Float) {
    private var w = -1f
    private var h = -1f
    private var effect: androidx.compose.ui.graphics.RenderEffect? = null

    @RequiresApi(Build.VERSION_CODES.S)
    fun forSize(width: Float, height: Float): androidx.compose.ui.graphics.RenderEffect {
        effect?.let { if (width == w && height == h) return it }
        w = width
        h = height
        val s = shader
        val lens = if (s != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            runCatching {
                s.setFloatUniform("size", width, height)
                s.setFloatUniform("band", bandPx)
                s.setFloatUniform("pull", pullPx)
                RenderEffect.createChainEffect(
                    RenderEffect.createColorFilterEffect(saturate(Saturation)),
                    RenderEffect.createChainEffect(
                        RenderEffect.createRuntimeShaderEffect(s, "content"),
                        RenderEffect.createBlurEffect(blurPx, blurPx, Shader.TileMode.CLAMP),
                    ),
                )
            }.getOrNull()
        } else {
            null
        }
        return (lens ?: frosted(blurPx)).asComposeRenderEffect().also { effect = it }
    }
}

@Composable
internal fun rememberGlassEffect(): GlassEffect {
    val density = LocalDensity.current
    return remember(density) {
        with(density) { GlassEffect(lensShader(), Blur.toPx(), LensBand.toPx(), LensPull.toPx()) }
    }
}

/**
 * The bottom bar's capsule of liquid glass, MariSolat's values: [backdrop]
 * drawn again blurred, bent at the edge (API 33+) and saturated, then the
 * fill, sheen, specular rim and soft shadows. [content] sits on the glass.
 */
@Composable
fun LiquidCapsule(
    backdrop: GlassBackdrop,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit = {},
) {
    val scheme = MaterialTheme.colorScheme
    val dark = scheme.background.luminance() < 0.5f
    val canBlur = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    // With blur the fill is thinner; without it, thicker so text behind doesn't clash.
    val fill = when {
        !canBlur -> scheme.surfaceContainer.copy(alpha = 0.94f)
        dark -> scheme.surfaceContainer.copy(alpha = 0.55f)
        else -> Color.White.copy(alpha = 0.62f)
    }
    val farShadow = if (dark) Color.Black.copy(alpha = 0.55f) else Color(0xFF1E1712).copy(alpha = 0.16f)
    val nearShadow = if (dark) Color.Black.copy(alpha = 0.25f) else Color(0xFF1E1712).copy(alpha = 0.05f)
    // The specular rim: bright top left, faint across the middle, a little bright again bottom right.
    val rim = Brush.linearGradient(
        0f to Color.White.copy(alpha = if (dark) 0.28f else 0.95f),
        0.45f to Color.White.copy(alpha = if (dark) 0.04f else 0.25f),
        1f to Color.White.copy(alpha = if (dark) 0.14f else 0.7f),
    )
    val hairline = if (dark) Color.Black.copy(alpha = 0.35f) else Color.Black.copy(alpha = 0.05f)
    val sheen = Brush.verticalGradient(
        0f to Color.White.copy(alpha = if (dark) 0.07f else 0.35f),
        0.55f to Color.Transparent,
    )
    val glass = rememberGlassEffect()
    val layer = rememberGraphicsLayer()
    var origin by remember { mutableStateOf(Offset.Zero) }

    Box(
        modifier
            .dropShadow(CircleShape, Shadow(radius = 28.dp, color = farShadow, spread = (-10).dp, offset = DpOffset(0.dp, 14.dp)))
            .dropShadow(CircleShape, Shadow(radius = 4.dp, color = nearShadow, offset = DpOffset(0.dp, 1.dp)))
            .onGloballyPositioned { origin = it.positionInWindow() }
            .clip(CircleShape)
            .drawBehind {
                if (canBlur && size.minDimension > 1f) {
                    val effect = glass.forSize(size.width, size.height)
                    if (layer.renderEffect !== effect) layer.renderEffect = effect
                    val shift = origin - backdrop.origin
                    layer.record(size = IntSize(size.width.toInt(), size.height.toInt())) {
                        translate(-shift.x, -shift.y) { drawLayer(backdrop.layer) }
                    }
                    drawLayer(layer)
                }
                drawRect(fill)
                drawRect(sheen)
            }
            .innerShadow(CircleShape, Shadow(radius = 2.dp, color = Color.White.copy(alpha = if (dark) 0.06f else 0.5f), offset = DpOffset(0.dp, 1.dp)))
            .border(1.dp, rim, CircleShape)
            .border(0.5.dp, hairline, CircleShape),
        content = content,
    )
}
