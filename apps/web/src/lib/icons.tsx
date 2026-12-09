import {
  Archive,
  BookOpen,
  Bookmark,
  Briefcase,
  Building,
  Calendar,
  CheckSquare,
  Code,
  Compass,
  Cpu,
  Database,
  FileText,
  Film,
  Flame,
  Folder,
  Globe,
  GraduationCap,
  Hash,
  Heart,
  Inbox,
  Layers,
  Lightbulb,
  Link,
  Music,
  PenTool,
  Quote,
  Sparkles,
  Star,
  Tag,
  Target,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react';

export const ICON_REGISTRY: Record<string, LucideIcon> = {
  BookOpen,
  FileText,
  User,
  Users,
  Tag,
  Folder,
  Lightbulb,
  CheckSquare,
  Calendar,
  Globe,
  Link,
  Code,
  Film,
  Music,
  Briefcase,
  GraduationCap,
  Heart,
  Star,
  Bookmark,
  Compass,
  Layers,
  Database,
  Sparkles,
  Flame,
  PenTool,
  Quote,
  Cpu,
  Target,
  Inbox,
  Archive,
  Hash,
  Building,
};

export const ICON_NAMES = Object.keys(ICON_REGISTRY);

export const EMOJI_PRESETS = [
  '📚',
  '📄',
  '👤',
  '🏷️',
  '💡',
  '🎯',
  '🗂️',
  '✍️',
  '🧠',
  '🔬',
  '🎬',
  '🎧',
  '💼',
  '🌱',
  '⚡',
  '🔖',
];

interface ObjectIconProps {
  icon?: string;
  color?: string;
  size?: number;
  className?: string;
}

export function ObjectIcon({
  icon,
  color,
  size = 16,
  className = '',
}: ObjectIconProps) {
  if (!icon) {
    const Fallback = FileText;
    return <Fallback size={size} style={color ? { color } : undefined} className={className} />;
  }

  const LucideComp = ICON_REGISTRY[icon];
  if (LucideComp) {
    return (
      <LucideComp
        size={size}
        style={color ? { color } : undefined}
        className={`shrink-0 ${className}`}
      />
    );
  }

  // Treat anything else as Emoji / custom glyph
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 leading-none ${className}`}
      style={{ fontSize: `${Math.max(12, size)}px`, width: size + 2, height: size + 2 }}
      aria-hidden="true"
    >
      {icon}
    </span>
  );
}
