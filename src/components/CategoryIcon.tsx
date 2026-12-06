import {
  Briefcase,
  BookOpen,
  Coffee,
  Dumbbell,
  Gamepad2,
  Moon,
  Code2,
  Music,
  Heart,
  Sparkles,
  Tag,
} from 'lucide-react'

const ICON_MAP = {
  Briefcase,
  BookOpen,
  Coffee,
  Dumbbell,
  Gamepad2,
  Moon,
  Code2,
  Music,
  Heart,
  Sparkles,
} as const

interface CategoryIconProps {
  name: string
  className?: string
}

/** 渲染分类语义图标，未匹配时回退为 Tag 图标 */
export function CategoryIcon({ name, className = 'w-4 h-4' }: CategoryIconProps) {
  const IconComp = ICON_MAP[name as keyof typeof ICON_MAP] ?? Tag
  return <IconComp className={className} />
}
