import 'package:flutter/material.dart';

import '../models/common.dart';
import '../theme/tokens.dart';

/// Infinite list for a [Paginated] page. Calls [onLoadMore] near the end and shows a
/// footer spinner while more pages exist. Always scrollable so pull-to-refresh works.
class FxPagedListView<T> extends StatefulWidget {
  const FxPagedListView({
    super.key,
    required this.page,
    required this.itemBuilder,
    required this.onLoadMore,
    this.padding = const EdgeInsets.all(FxSpacing.s4),
    this.header,
    this.gap = FxSpacing.s3,
  });

  final Paginated<T> page;
  final Widget Function(BuildContext context, T item) itemBuilder;
  final Future<void> Function() onLoadMore;
  final EdgeInsetsGeometry padding;
  final Widget? header;
  final double gap;

  @override
  State<FxPagedListView<T>> createState() => _FxPagedListViewState<T>();
}

class _FxPagedListViewState<T> extends State<FxPagedListView<T>> {
  final ScrollController _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    _scroll.addListener(_onScroll);
  }

  void _onScroll() {
    if (!widget.page.hasMore) return;
    if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 400) {
      widget.onLoadMore();
    }
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final int headerCount = widget.header == null ? 0 : 1;
    final List<T> items = widget.page.items;
    return ListView.builder(
      controller: _scroll,
      physics: const AlwaysScrollableScrollPhysics(),
      padding: widget.padding,
      itemCount: items.length + headerCount + 1,
      itemBuilder: (BuildContext context, int i) {
        if (headerCount == 1 && i == 0) return widget.header!;
        final int index = i - headerCount;
        if (index == items.length) {
          if (!widget.page.hasMore) return const SizedBox.shrink();
          return const Padding(
            padding: EdgeInsets.symmetric(vertical: FxSpacing.s4),
            child: Center(child: SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2))),
          );
        }
        return Padding(
          padding: EdgeInsets.only(bottom: widget.gap),
          child: widget.itemBuilder(context, items[index]),
        );
      },
    );
  }
}

/// Single-choice row with a radio indicator. Used for addresses, payment methods and reasons.
class FxSelectTile extends StatelessWidget {
  const FxSelectTile({
    super.key,
    required this.title,
    required this.selected,
    required this.onTap,
    this.subtitle,
    this.leading,
    this.trailing,
    this.enabled = true,
  });

  final String title;
  final String? subtitle;
  final bool selected;
  final VoidCallback onTap;
  final IconData? leading;
  final Widget? trailing;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final Color fg = enabled ? c.text : c.textDisabled;
    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      enabled: enabled,
      button: true,
      label: subtitle == null ? title : '$title, $subtitle',
      excludeSemantics: true,
      child: Material(
        color: selected ? c.secondarySoft : c.surface,
        shape: RoundedRectangleBorder(
          borderRadius: FxRadius.input,
          side: BorderSide(color: selected ? c.secondary : c.border, width: selected ? 1.5 : 1),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: enabled ? onTap : null,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: FxSpacing.touchTarget + FxSpacing.s2),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s3, vertical: FxSpacing.s3),
              child: Row(
                children: <Widget>[
                  Icon(
                    selected ? Icons.radio_button_checked : Icons.radio_button_unchecked,
                    size: 22,
                    color: !enabled ? c.textDisabled : (selected ? c.secondary : c.textSubtle),
                  ),
                  const SizedBox(width: FxSpacing.s3),
                  if (leading != null) ...<Widget>[
                    Icon(leading, size: 20, color: enabled ? c.textMuted : c.textDisabled),
                    const SizedBox(width: FxSpacing.s3),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Text(title, style: t.titleSmall?.copyWith(color: fg)),
                        if (subtitle != null) ...<Widget>[
                          const SizedBox(height: 2),
                          Text(subtitle!, style: t.bodySmall?.copyWith(color: enabled ? c.textMuted : c.textDisabled)),
                        ],
                      ],
                    ),
                  ),
                  if (trailing != null) ...<Widget>[const SizedBox(width: FxSpacing.s2), trailing!],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
