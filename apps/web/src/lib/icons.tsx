import {
  Archive,
  BookMarked,
  BookOpen,
  Bookmark,
  Brain,
  Briefcase,
  Building,
  Calendar,
  Camera,
  CheckSquare,
  ClipboardList,
  Code,
  Coffee,
  Compass,
  Cpu,
  Crown,
  Database,
  FileText,
  Files,
  Film,
  Flag,
  Flame,
  Folder,
  Gem,
  Gift,
  Globe,
  GraduationCap,
  Hash,
  Headphones,
  Heart,
  Home,
  Image,
  Inbox,
  Languages,
  Layers,
  Leaf,
  Library,
  Lightbulb,
  Link,
  ListChecks,
  ListTodo,
  MapPin,
  Mic,
  Microscope,
  Moon,
  Mountain,
  Music,
  NotebookPen,
  NotebookText,
  Paperclip,
  Pencil,
  PenLine,
  PenTool,
  Pin,
  Play,
  Quote,
  Rocket,
  ScrollText,
  Search,
  Sparkles,
  Sprout,
  Star,
  StickyNote,
  Sun,
  Tag,
  Target,
  Trophy,
  User,
  Users,
  Video,
  Youtube,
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
  // Writing & notes
  NotebookPen,
  NotebookText,
  BookMarked,
  Library,
  PenLine,
  Pencil,
  StickyNote,
  ScrollText,
  ClipboardList,
  Files,
  // Thinking, study & organization
  Brain,
  Microscope,
  Languages,
  ListTodo,
  ListChecks,
  Flag,
  Pin,
  Paperclip,
  Search,
  // Media & everyday life
  Youtube,
  Video,
  Play,
  Camera,
  Image,
  Mic,
  Headphones,
  Coffee,
  Home,
  MapPin,
  Rocket,
  // Nature & objects
  Leaf,
  Sprout,
  Sun,
  Moon,
  Mountain,
  Gift,
  Trophy,
  Crown,
  Gem,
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
  // Writing & documents
  '📝',
  '📓',
  '📔',
  '🗒️',
  '📑',
  '📌',
  '📎',
  // Knowledge & study
  '🎓',
  '📖',
  '🔍',
  '🌐',
  '🧭',
  '🗺️',
  '💻',
  '📱',
  // Ideas & symbols
  '✨',
  '🌟',
  '💭',
  '💬',
  '🧩',
  '🔑',
  '💎',
  '🏆',
  // Life & nature
  '☕',
  '🏠',
  '🌙',
  '☀️',
  '🌸',
  '🌳',
  '🐱',
  '🐶',
  '🎨',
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
