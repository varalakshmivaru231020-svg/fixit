import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

/// Maps the catalogue `iconKey` to a Lucide icon. Unknown keys fall back to a wrench.
IconData categoryIcon(String key) {
  switch (key.toLowerCase()) {
    case 'ac':
    case 'ac-repair':
    case 'wind':
    case 'fan':
      return LucideIcons.wind;
    case 'electrical':
    case 'zap':
      return LucideIcons.zap;
    case 'plumbing':
    case 'droplet':
    case 'droplets':
      return LucideIcons.droplets;
    case 'cleaning':
    case 'sparkles':
      return LucideIcons.sparkles;
    case 'painting':
    case 'paintbrush':
      return LucideIcons.paintbrush;
    case 'carpentry':
    case 'hammer':
      return LucideIcons.hammer;
    case 'pest':
    case 'pest-control':
    case 'bug':
      return LucideIcons.bug;
    case 'appliance':
    case 'appliances':
    case 'tv':
      return LucideIcons.tv;
    case 'ro':
    case 'water-purifier':
      return LucideIcons.cupSoda;
    case 'home':
      return LucideIcons.home;
    case 'more':
    case 'grid':
      return LucideIcons.layoutGrid;
    default:
      return LucideIcons.wrench;
  }
}
