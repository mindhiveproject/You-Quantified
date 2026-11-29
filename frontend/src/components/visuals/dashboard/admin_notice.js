import React, { useContext } from "react";
import { UserContext } from "../../../App";

// Said on the tabs that change the visual, to an admin who is editing someone
// else's: what they change is saved for every user.
export function AdminNotice({ visMetadata }) {
  const { currentUser } = useContext(UserContext);
  const isAdminEdit = currentUser?.isAdmin && visMetadata?.author?.id !== currentUser.id;
  if (!isAdminEdit) return null;

  return (
    <div className="notice-bar">
      <p className="m-0">
        You're using an admin account. Changes you make to this visual will be
        saved this way for every user.
      </p>
    </div>
  );
}
