import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { GroupService } from '@/api/services';

export const fetchMyGroups = createAsyncThunk(
  'groups/fetchMyGroups',
  async (_, { rejectWithValue }) => {
    try {
      const groups = await GroupService.getMyGroups();
      return groups;
    } catch (error: any) {
      return rejectWithValue(
        error?.response?.data?.message || error?.message || 'Failed to fetch groups',
      );
    }
  },
);

export const fetchGroupDetails = createAsyncThunk(
  'groups/fetchDetails',
  async (groupId: string, { rejectWithValue }) => {
    try {
      const [group, timeline] = await Promise.all([
        GroupService.getGroupById(groupId),
        GroupService.getRotationTimeline(groupId),
      ]);
      return { group, timeline };
    } catch (error: any) {
      return rejectWithValue(
        error?.response?.data?.message || error?.message || 'Failed to fetch group details',
      );
    }
  },
);

export const fetchGroupActivity = createAsyncThunk(
  'groups/fetchActivity',
  async (groupId: string, { rejectWithValue }) => {
    try {
      return await GroupService.getActivityFeed(groupId);
    } catch (error: any) {
      return rejectWithValue(
        error?.response?.data?.message || error?.message || 'Failed to fetch activity',
      );
    }
  },
);

export const joinGroupThunk = createAsyncThunk(
  'groups/join',
  async (inviteCode: string, { dispatch, rejectWithValue }) => {
    try {
      const response = await GroupService.joinGroup(inviteCode);
      dispatch(fetchMyGroups());
      return response;
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || 'Failed to join group';
      return rejectWithValue(message);
    }
  },
);

export const updateStatusThunk = createAsyncThunk(
  'groups/updateStatus',
  async ({ groupId, status }: { groupId: string; status: any }, { rejectWithValue }) => {
    try {
      const updatedGroup = await GroupService.updateGroupStatus(groupId, status);
      return updatedGroup;
    } catch (error: any) {
      return rejectWithValue(
        error?.response?.data?.message || error?.message || 'Failed to update status',
      );
    }
  },
);

const groupSlice = createSlice({
  name: 'groups',
  initialState: {
    activeGroups: [] as any[],
    completedGroups: [] as any[],
    currentGroup: null as any,
    currentTimeline: [] as any[],
    currentActivity: [] as any[],
    isLoading: false,
    isDetailLoading: false,
    error: null as string | null,
  },
  reducers: {
    clearGroupError: (state) => {
      state.error = null;
    },
    memberJoinedRealtime: (state, action) => {
      const { groupId, member } = action.payload;

      if (state.currentGroup && state.currentGroup.id === groupId) {
        state.currentGroup.membersCount = (state.currentGroup.membersCount || 0) + 1;
        if (!state.currentGroup.members) state.currentGroup.members = [];
        state.currentGroup.members.push({ user: member });
      }

      const groupInList = state.activeGroups.find((g) => g.id === groupId);
      if (groupInList) {
        groupInList.membersCount = (groupInList.membersCount || 0) + 1;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      // Fetch All Groups
      .addCase(fetchMyGroups.pending, (state) => {
        state.isLoading = true;
        state.error = null; // ✅ Clear previous error on retry
      })
      .addCase(fetchMyGroups.fulfilled, (state, action) => {
        state.isLoading = false;
        state.error = null;
        const groups = Array.isArray(action.payload) ? action.payload : [];
        state.activeGroups = groups.filter(
          (g: any) => g.status === 'ACTIVE' || g.status === 'PENDING',
        );
        state.completedGroups = groups.filter((g: any) => g.status === 'COMPLETED');
      })
      .addCase(fetchMyGroups.rejected, (state, action) => {
        state.isLoading = false;
        state.error = (action.payload as string) || 'Failed to fetch groups';
      })
      // Fetch Specific Group Details
      .addCase(fetchGroupDetails.pending, (state) => {
        state.isDetailLoading = true;
        state.error = null; // ✅ Clear previous error
      })
      .addCase(fetchGroupDetails.fulfilled, (state, action) => {
        state.isDetailLoading = false;
        state.error = null;
        state.currentGroup = action.payload.group;
        state.currentTimeline = action.payload.timeline;
      })
      .addCase(fetchGroupDetails.rejected, (state, action) => {
        state.isDetailLoading = false;
        state.error = (action.payload as string) || 'Failed to fetch group details';
      })
      .addCase(fetchGroupActivity.fulfilled, (state, action) => {
        state.currentActivity = action.payload;
      })
      .addCase(updateStatusThunk.fulfilled, (state, action) => {
        if (state.currentGroup && state.currentGroup.id === action.payload.id) {
          state.currentGroup.status = action.payload.status;
        }
        state.activeGroups = state.activeGroups.map((g: any) =>
          g.id === action.payload.id ? { ...g, status: action.payload.status } : g,
        );
      });
  },
});

export const { memberJoinedRealtime, clearGroupError } = groupSlice.actions;
export default groupSlice.reducer;