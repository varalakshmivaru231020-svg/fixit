import 'package:flutter/material.dart';

import '../theme/tokens.dart';

/// Pulsing placeholder block. Use for content loading, never a spinner.
class FxSkeleton extends StatefulWidget {
  const FxSkeleton({super.key, this.width, this.height = 16, this.radius = FxRadius.sm, this.circle = false});
  const FxSkeleton.circle({super.key, required double size})
      : width = size,
        height = size,
        radius = FxRadius.full,
        circle = true;

  final double? width;
  final double height;
  final double radius;
  final bool circle;

  @override
  State<FxSkeleton> createState() => _FxSkeletonState();
}

class _FxSkeletonState extends State<FxSkeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100));
  late final Animation<double> _a = Tween<double>(begin: 0.45, end: 1).animate(CurvedAnimation(parent: _c, curve: Curves.easeInOut));

  @override
  void initState() {
    super.initState();
    _c.repeat(reverse: true);
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final bool reduce = MediaQuery.of(context).disableAnimations;
    final Widget box = Container(
      width: widget.width,
      height: widget.height,
      decoration: BoxDecoration(
        color: FxColors.surfaceSunken,
        shape: widget.circle ? BoxShape.circle : BoxShape.rectangle,
        borderRadius: widget.circle ? null : BorderRadius.circular(widget.radius),
      ),
    );
    return ExcludeSemantics(child: reduce ? box : FadeTransition(opacity: _a, child: box));
  }
}

/// A card-shaped skeleton for list rows.
class FxSkeletonCard extends StatelessWidget {
  const FxSkeletonCard({super.key, this.lines = 2, this.leading = true, this.height});
  final int lines;
  final bool leading;
  final double? height;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      padding: const EdgeInsets.all(FxSpace.s4),
      decoration: BoxDecoration(color: FxColors.surface, borderRadius: FxRadius.card, border: Border.all(color: FxColors.border)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          if (leading) ...<Widget>[const FxSkeleton.circle(size: 44), const SizedBox(width: FxSpace.s3)],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: List<Widget>.generate(lines, (int i) {
                return Padding(
                  padding: EdgeInsets.only(bottom: i == lines - 1 ? 0 : FxSpace.s2),
                  child: FxSkeleton(height: i == 0 ? 16 : 12, width: i == 0 ? double.infinity : 160),
                );
              }),
            ),
          ),
        ],
      ),
    );
  }
}

/// Column of [count] skeleton cards.
class FxSkeletonList extends StatelessWidget {
  const FxSkeletonList({super.key, this.count = 4, this.lines = 2, this.padding = const EdgeInsets.all(FxSpace.s4)});
  final int count;
  final int lines;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Loading',
      liveRegion: true,
      child: Padding(
        padding: padding,
        child: Column(
          children: List<Widget>.generate(count, (int i) => Padding(padding: const EdgeInsets.only(bottom: FxSpace.s3), child: FxSkeletonCard(lines: lines))),
        ),
      ),
    );
  }
}
