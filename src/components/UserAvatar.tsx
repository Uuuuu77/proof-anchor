interface UserAvatarProps {
  displayName?: string | null;
}

const initialsFromName = (name: string) => {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "JD";
};

export const UserAvatar = ({ displayName }: UserAvatarProps) => {
  const initials = initialsFromName(displayName || "John Njuguna");

  return (
    <div className="w-8 h-8 rounded-full bg-accent/20 text-accent text-xs font-semibold flex items-center justify-center">
      {initials}
    </div>
  );
};
