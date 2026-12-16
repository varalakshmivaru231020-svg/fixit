import 'package:flutter/material.dart';

import '../theme/tokens.dart';

/// Pulsing placeholder block. Animates opacity only; stops under reduced motion.
class FxSkeleton extends StatefulWidget {
  const FxSkeleton({super.key, this.width, this.height = 16, this.radius = FxRadius.sm, this.circle = false});

  const FxSkeleton.text({super.key, this.width, this.height = 14})
      : radius = FxRadius.xs,
        circle = false;

  const FxSkeleton.circle({super.key, required double size})
      : width = size,
        height = size,
        radius = 0,
        circle = true;

  final double? width;
  final double height;
  final double radius;
  final bool circle;

  @override
  State<FxSkeleton> createState() => _FxSkeletonState();
}

class _FxSkeletonState extends State<FxSkeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _controller =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 900));
  late final Animation<double> _opacity = Tween<double>(begin: 1, end: 0.45)
      .animate(CurvedAnimation(parent: _controller, curve: Curves.easeInOut));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _controller.stop();
      _controller.value = 0;
    } else if (!_controller.isAnimating) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    return ExcludeSemantics(
      child: FadeTransition(
        opacity: _opacity,
        child: Container(
          width: widget.width,
          height: widget.height,
          decoration: BoxDecoration(
            color: c.surfaceSunken,
            shape: widget.circle ? BoxShape.circle : BoxShape.rectangle,
            borderRadius: widget.circle ? null : BorderRadius.circular(widget.radius),
          ),
        ),
      ),
    );
  }
}

/// Card-shaped skeleton for list items.
class FxSkeletonCard extends StatelessWidget {
  const FxSkeletonCard({super.key, this.height = 96, this.lines = 2, this.leading = true});

  final double height;
  final int lines;
  final bool leading;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    return Container(
      padding: const EdgeInsets.all(FxSpacing.s4),
      decoration: BoxDecoration(color: c.surface, borderRadius: FxRadius.card, border: Border.all(color: c.border)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          if (leading) ...<Widget>[
            const FxSkeleton(width: 56, height: 56, radius: FxRadius.md),
            const SizedBox(width: FxSpacing.s3),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                const FxSkeleton.text(width: 160),
                for (int i = 0; i < lines; i++) ...<Widget>[
                  const SizedBox(height: FxSpacing.s2),
                  FxSkeleton.text(width: i.isEven ? 220 : 120),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Vertical list of skeleton cards.
class FxSkeletonList extends StatelessWidget {
  const FxSkeletonList({super.key, this.count = 4, this.padding = const EdgeInsets.all(FxSpacing.s4)});

  final int count;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    return ListView.separated(
      padding: padding,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: count,
      separatorBuilder: (BuildContext _, int __) => const SizedBox(height: FxSpacing.s3),
      itemBuilder: (BuildContext _, int __) => const FxSkeletonCard(),
    );
  }
}
