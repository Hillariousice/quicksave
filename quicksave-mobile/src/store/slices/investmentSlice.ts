import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import {
  BrokerageAsset,
  InvestmentPlan,
  InvestmentPortfolio,
  investmentApi,
} from '../../api/investmentApi';

interface InvestmentState {
  portfolio: InvestmentPortfolio | null;
  plans: InvestmentPlan[];
  assets: BrokerageAsset[];
  loading: boolean;
  actionLoading: boolean;
  error: string | null;
}

const initialState: InvestmentState = {
  portfolio: null,
  plans: [],
  assets: [],
  loading: false,
  actionLoading: false,
  error: null,
};

export const fetchInvestmentPortfolio = createAsyncThunk(
  'investment/fetchPortfolio',
  async (_, { rejectWithValue }) => {
    try {
      const res = await investmentApi.getPortfolio();
      return res.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to load portfolio');
    }
  }
);

export const fetchInvestmentPlans = createAsyncThunk(
  'investment/fetchPlans',
  async (_, { rejectWithValue }) => {
    try {
      const res = await investmentApi.listPlans();
      return res.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to load plans');
    }
  }
);

export const searchBrokerageAssets = createAsyncThunk(
  'investment/searchAssets',
  async (query: string | undefined, { rejectWithValue }) => {
    try {
      const res = await investmentApi.searchAssets(query);
      return res.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to load assets');
    }
  }
);

const investmentSlice = createSlice({
  name: 'investment',
  initialState,
  reducers: {
    clearInvestmentError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchInvestmentPortfolio.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchInvestmentPortfolio.fulfilled, (state, action) => {
        state.loading = false;
        state.portfolio = action.payload;
      })
      .addCase(fetchInvestmentPortfolio.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchInvestmentPlans.fulfilled, (state, action) => {
        state.plans = action.payload;
      })
      .addCase(searchBrokerageAssets.fulfilled, (state, action) => {
        state.assets = action.payload;
      });
  },
});

export const { clearInvestmentError } = investmentSlice.actions;
export default investmentSlice.reducer;
