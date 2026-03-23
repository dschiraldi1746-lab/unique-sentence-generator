import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  Dimensions,
  RefreshControl,
  Animated,
  Linking,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';

const EXPO_PUBLIC_BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// ============ TYPES ============
interface HuntResult {
  id: string;
  source: string;
  url: string;
  title: string;
  description: string;
  extractedSkill: string;
  riskTier: string;
  huntedAt: string;
  perplexityFormat?: any;
}

interface RevenueData {
  total_skills: number;
  total_daily_revenue: number;
  total_monthly_revenue: number;
  total_yearly_revenue: number;
  breakdown: {
    red: { count: number; daily: number };
    yellow: { count: number; daily: number };
    green: { count: number; daily: number };
  };
  top_earners: Array<{
    skill_name: string;
    daily_avg: number;
    tier: string;
    category: string;
  }>;
}

interface ResearchData {
  skill: string;
  github_forks: Array<any>;
  reddit_threads: Array<any>;
  upgrade: any;
  total_research_items: number;
}

interface DeployPackage {
  skill: any;
  perplexity_json: any;
  grey_man_config: any;
  revenue_estimate: any;
}

// ============ NEURAL CORE CATEGORIES ============
const NEURAL_CATEGORIES = [
  { id: 'all', name: 'All Skills', icon: 'grid-outline', gradient: ['#3b82f6', '#8b5cf6'] },
  { id: 'top', name: '🏆 Top Ranked', icon: 'trophy', gradient: ['#fbbf24', '#f59e0b'] },
  { id: 'red', name: 'Power $$$', icon: 'flash', gradient: ['#ef4444', '#f97316'] },
  { id: 'yellow', name: 'Experimental', icon: 'flask', gradient: ['#f59e0b', '#eab308'] },
  { id: 'money', name: 'Money Makers', icon: 'logo-bitcoin', gradient: ['#10b981', '#14b8a6'] },
  { id: 'scrapers', name: 'Scrapers', icon: 'code-slash', gradient: ['#8b5cf6', '#a855f7'] },
];

// ============ MAIN COMPONENT ============
export default function NeuralCoreV3() {
  // Navigation state
  const [activeLayer, setActiveLayer] = useState<'canvas' | 'detail' | 'deploy'>('canvas');
  
  // Data state
  const [skills, setSkills] = useState<HuntResult[]>([]);
  const [filteredSkills, setFilteredSkills] = useState<HuntResult[]>([]);
  const [selectedSkill, setSelectedSkill] = useState<HuntResult | null>(null);
  const [researchData, setResearchData] = useState<ResearchData | null>(null);
  const [deployPackage, setDeployPackage] = useState<DeployPackage | null>(null);
  const [revenueData, setRevenueData] = useState<RevenueData | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [mutants, setMutants] = useState<any[]>([]);
  const [clusters, setClusters] = useState<any>(null);
  const [rankings, setRankings] = useState<any>(null);
  const [liveEarnings, setLiveEarnings] = useState<any>(null);
  
  // UI state
  const [isLoading, setIsLoading] = useState(true);
  const [isHunting, setIsHunting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [huntQuery, setHuntQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [showRevenuePanel, setShowRevenuePanel] = useState(false);
  
  // Animation refs
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(50)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const revenueFlowAnim = useRef(new Animated.Value(0)).current;

  // ============ ANIMATIONS ============
  useEffect(() => {
    // Entry animation
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        tension: 50,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();
    
    // Pulse animation for live indicator
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.2,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    ).start();
    
    // Revenue flow animation
    Animated.loop(
      Animated.timing(revenueFlowAnim, {
        toValue: 1,
        duration: 3000,
        useNativeDriver: true,
      })
    ).start();
  }, []);

  // ============ LOAD DATA ============
  useEffect(() => {
    loadAllData();
  }, []);
  
  const loadAllData = async () => {
    setIsLoading(true);
    await Promise.all([
      loadSkills(),
      loadStats(),
      loadRevenue(),
      loadMutants(),
      loadRankings(),
    ]);
    setIsLoading(false);
  };
  
  const loadSkills = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/hunt/results?limit=150`);
      const data = await response.json();
      setSkills(data);
      setFilteredSkills(data);
    } catch (error) {
      console.error('Error loading skills:', error);
    }
  };
  
  const loadStats = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/hunt/stats`);
      const data = await response.json();
      setStats(data);
    } catch (error) {
      console.error('Error loading stats:', error);
    }
  };
  
  const loadRevenue = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/revenue/dashboard`);
      const data = await response.json();
      setRevenueData(data.dashboard);
    } catch (error) {
      console.error('Error loading revenue:', error);
    }
  };
  
  const loadMutants = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/mutants`);
      const data = await response.json();
      setMutants(data.mutants || []);
    } catch (error) {
      console.error('Error loading mutants:', error);
    }
  };
  
  const loadRankings = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/rankings/daily`);
      const data = await response.json();
      setRankings(data.rankings);
    } catch (error) {
      console.error('Error loading rankings:', error);
    }
  };
  
  const loadLiveEarnings = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/live/earnings`);
      const data = await response.json();
      setLiveEarnings(data.earnings);
    } catch (error) {
      console.error('Error loading live earnings:', error);
    }
  };
  
  // Refresh live earnings every 30 seconds
  useEffect(() => {
    loadLiveEarnings();
    const interval = setInterval(loadLiveEarnings, 30000);
    return () => clearInterval(interval);
  }, []);
  
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAllData();
    setRefreshing(false);
  }, []);

  // ============ HUNT ============
  const handleHunt = async () => {
    if (!huntQuery.trim()) return;
    
    setIsHunting(true);
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/hunt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: huntQuery,
          sources: ['hackernews', 'github', 'reddit', '4chan', 'twitter', 'arxiv', 'producthunt'],
          limit: 50,
        }),
      });
      
      const data = await response.json();
      console.log('Hunt complete:', data.message);
      
      await loadAllData();
      setHuntQuery('');
    } catch (error) {
      console.error('Hunt error:', error);
    } finally {
      setIsHunting(false);
    }
  };

  // ============ FILTER ============
  const filterSkills = (category: string) => {
    setSelectedCategory(category);
    
    if (category === 'all') {
      setFilteredSkills(skills);
    } else if (category === 'top') {
      // Filter by top ranked skills
      if (rankings?.top_overall) {
        const topIds = rankings.top_overall.map((s: any) => s.skill_id);
        setFilteredSkills(skills.filter(s => topIds.includes(s.id)));
      }
    } else if (category === 'red') {
      setFilteredSkills(skills.filter(s => s.riskTier === 'red'));
    } else if (category === 'yellow') {
      setFilteredSkills(skills.filter(s => s.riskTier === 'yellow'));
    } else if (category === 'money') {
      setFilteredSkills(skills.filter(s => 
        s.riskTier === 'red' || 
        s.title.toLowerCase().includes('trading') || 
        s.title.toLowerCase().includes('money') ||
        s.description.toLowerCase().includes('arb')
      ));
    } else if (category === 'scrapers') {
      setFilteredSkills(skills.filter(s => 
        s.title.toLowerCase().includes('scraper') || 
        s.description.toLowerCase().includes('scraping') ||
        s.description.toLowerCase().includes('crawler')
      ));
    }
  };

  // ============ SKILL ACTIONS ============
  const openSkillDetail = async (skill: HuntResult) => {
    setSelectedSkill(skill);
    setActiveLayer('detail');
    
    // Load research and deploy data
    try {
      const [researchRes, deployRes] = await Promise.all([
        fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/research/${skill.id}`),
        fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/deploy/${skill.id}`),
      ]);
      
      const researchJson = await researchRes.json();
      const deployJson = await deployRes.json();
      
      setResearchData(researchJson.research);
      setDeployPackage(deployJson);
    } catch (error) {
      console.error('Error loading skill data:', error);
    }
  };

  // ============ CLIPBOARD ============
  const copyToClipboard = async (text: string, label: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedText(label);
        setTimeout(() => setCopiedText(null), 2000);
      }
    } catch (error) {
      console.error('Copy error:', error);
    }
  };

  const openURL = (url: string) => {
    Linking.openURL(url);
  };

  // ============ HELPERS ============
  const getRiskGradient = (tier: string): string[] => {
    switch (tier) {
      case 'red': return ['#ef4444', '#dc2626'];
      case 'yellow': return ['#f59e0b', '#d97706'];
      case 'green': return ['#10b981', '#059669'];
      default: return ['#6b7280', '#4b5563'];
    }
  };
  
  const getRiskEmoji = (tier: string) => {
    switch (tier) {
      case 'red': return '🔴';
      case 'yellow': return '🟡';
      case 'green': return '🟢';
      default: return '⚪';
    }
  };
  
  const getRiskLabel = (tier: string) => {
    switch (tier) {
      case 'red': return 'POWER';
      case 'yellow': return 'EXPERIMENTAL';
      case 'green': return 'VANILLA';
      default: return 'UNKNOWN';
    }
  };

  // ============ RENDER NEURAL CANVAS ============
  const renderNeuralCanvas = () => (
    <View style={styles.canvasContainer}>
      {/* Hero Header with Revenue */}
      <Animated.View 
        style={[
          styles.heroHeader,
          {
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
          }
        ]}
      >
        <LinearGradient
          colors={['rgba(15, 23, 42, 0.95)', 'rgba(30, 41, 59, 0.9)']}
          style={styles.heroGradient}
        >
          <View style={styles.heroTitleRow}>
            <View style={styles.heroLeft}>
              <Text style={styles.heroTitle}>🧠 Neural Core</Text>
              <View style={styles.versionBadge}>
                <Text style={styles.versionText}>v3.0</Text>
              </View>
            </View>
            <TouchableOpacity 
              style={styles.revenueChip}
              onPress={() => setShowRevenuePanel(!showRevenuePanel)}
            >
              <Animated.View style={[styles.liveDot, { transform: [{ scale: pulseAnim }] }]} />
              <Text style={styles.revenueChipText}>
                💰 ${revenueData?.total_daily_revenue?.toFixed(0) || 0}/day
              </Text>
            </TouchableOpacity>
          </View>
          
          <Text style={styles.heroSubtitle}>
            {stats?.total || 0} skills • 7 platforms • Autonomous hunting
          </Text>
        </LinearGradient>
      </Animated.View>

      {/* Revenue Panel (Expandable) */}
      {showRevenuePanel && revenueData && (
        <Animated.View style={styles.revenuePanel}>
          <LinearGradient
            colors={['rgba(16, 185, 129, 0.15)', 'rgba(6, 78, 59, 0.2)']}
            style={styles.revenuePanelGradient}
          >
            <View style={styles.revenueBigNumbers}>
              <View style={styles.revenueNumberItem}>
                <Text style={styles.revenueNumberBig}>${revenueData.total_daily_revenue.toFixed(0)}</Text>
                <Text style={styles.revenueNumberLabel}>Daily</Text>
              </View>
              <View style={styles.revenueNumberDivider} />
              <View style={styles.revenueNumberItem}>
                <Text style={styles.revenueNumberBig}>${revenueData.total_monthly_revenue.toFixed(0)}</Text>
                <Text style={styles.revenueNumberLabel}>Monthly</Text>
              </View>
              <View style={styles.revenueNumberDivider} />
              <View style={styles.revenueNumberItem}>
                <Text style={styles.revenueNumberBig}>${revenueData.total_yearly_revenue.toFixed(0)}</Text>
                <Text style={styles.revenueNumberLabel}>Yearly</Text>
              </View>
            </View>
            
            <View style={styles.revenueTiers}>
              <View style={styles.revenueTierItem}>
                <View style={[styles.tierIndicator, { backgroundColor: '#ef4444' }]} />
                <Text style={styles.tierLabel}>Power</Text>
                <Text style={styles.tierValue}>${revenueData.breakdown.red.daily}/day</Text>
              </View>
              <View style={styles.revenueTierItem}>
                <View style={[styles.tierIndicator, { backgroundColor: '#f59e0b' }]} />
                <Text style={styles.tierLabel}>Experimental</Text>
                <Text style={styles.tierValue}>${revenueData.breakdown.yellow.daily}/day</Text>
              </View>
              <View style={styles.revenueTierItem}>
                <View style={[styles.tierIndicator, { backgroundColor: '#10b981' }]} />
                <Text style={styles.tierLabel}>Vanilla</Text>
                <Text style={styles.tierValue}>${revenueData.breakdown.green.daily}/day</Text>
              </View>
            </View>
          </LinearGradient>
        </Animated.View>
      )}

      {/* Hunt Input - Glassmorphism */}
      <View style={styles.huntContainer}>
        <View style={styles.huntInputWrapper}>
          <Ionicons name="flash" size={22} color="#ef4444" />
          <TextInput
            style={styles.huntInput}
            placeholder="Hunt: scraper | jailbreak | crypto arb"
            placeholderTextColor="rgba(255,255,255,0.4)"
            value={huntQuery}
            onChangeText={setHuntQuery}
            onSubmitEditing={handleHunt}
          />
          {isHunting && <ActivityIndicator size="small" color="#ef4444" />}
        </View>
        <TouchableOpacity
          style={[styles.huntButton, isHunting && styles.huntButtonActive]}
          onPress={handleHunt}
          disabled={isHunting}
        >
          <LinearGradient
            colors={isHunting ? ['#7f1d1d', '#991b1b'] : ['#ef4444', '#dc2626']}
            style={styles.huntButtonGradient}
          >
            <Text style={styles.huntButtonText}>{isHunting ? '...' : 'Hunt'}</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* Category Pills - Horizontal Scroll */}
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        style={styles.categoryScroll}
        contentContainerStyle={styles.categoryContainer}
      >
        {NEURAL_CATEGORIES.map((cat) => (
          <TouchableOpacity
            key={cat.id}
            onPress={() => filterSkills(cat.id)}
            activeOpacity={0.7}
          >
            <LinearGradient
              colors={selectedCategory === cat.id ? cat.gradient : ['rgba(31,41,55,0.6)', 'rgba(31,41,55,0.4)']}
              style={[
                styles.categoryPill,
                selectedCategory === cat.id && styles.categoryPillActive,
              ]}
            >
              <Ionicons 
                name={cat.icon as any} 
                size={16} 
                color={selectedCategory === cat.id ? '#fff' : 'rgba(255,255,255,0.6)'} 
              />
              <Text style={[
                styles.categoryText,
                selectedCategory === cat.id && styles.categoryTextActive,
              ]}>
                {cat.name}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Hunting Banner */}
      {isHunting && (
        <View style={styles.huntingBanner}>
          <LinearGradient
            colors={['rgba(16, 185, 129, 0.2)', 'rgba(5, 150, 105, 0.15)']}
            style={styles.huntingBannerGradient}
          >
            <Animated.View style={[styles.huntingDotLive, { transform: [{ scale: pulseAnim }] }]} />
            <Text style={styles.huntingText}>
              🕷️ HUNTING: HN • GitHub • Reddit • 4chan • X • arXiv • ProductHunt
            </Text>
          </LinearGradient>
        </View>
      )}

      {/* Live Earnings Banner - ITERATION 8 */}
      {liveEarnings && liveEarnings.deployed_count > 0 && (
        <View style={styles.liveEarningsBanner}>
          <LinearGradient
            colors={['rgba(239, 68, 68, 0.2)', 'rgba(220, 38, 38, 0.15)']}
            style={styles.liveEarningsGradient}
          >
            <Animated.View style={[styles.liveIndicator, { transform: [{ scale: pulseAnim }] }]} />
            <View style={styles.liveEarningsInfo}>
              <Text style={styles.liveEarningsLabel}>🔴 LIVE EARNINGS</Text>
              <Text style={styles.liveEarningsValue}>
                ${liveEarnings.total_earned_simulated?.toFixed(2)} earned
              </Text>
            </View>
            <View style={styles.liveEarningsRate}>
              <Text style={styles.liveRateValue}>${liveEarnings.total_hourly_rate}/hr</Text>
              <Text style={styles.liveRateLabel}>{liveEarnings.deployed_count} skills running</Text>
            </View>
          </LinearGradient>
        </View>
      )}

      {/* Quick Deploy for Beginners - ITERATION 2 */}
      {rankings?.top_overall?.[0] && (
        <TouchableOpacity 
          style={styles.quickDeployBanner}
          onPress={() => {
            const topSkill = skills.find(s => s.id === rankings.top_overall[0].skill_id);
            if (topSkill) openSkillDetail(topSkill);
          }}
        >
          <LinearGradient
            colors={['rgba(16, 185, 129, 0.25)', 'rgba(5, 150, 105, 0.15)']}
            style={styles.quickDeployGradient}
          >
            <View style={styles.quickDeployLeft}>
              <Text style={styles.quickDeployTitle}>🚀 QUICK DEPLOY</Text>
              <Text style={styles.quickDeploySkill}>{rankings.top_overall[0].skill_name?.substring(0, 30)}...</Text>
              <Text style={styles.quickDeployRevenue}>${rankings.top_overall[0].revenue_estimate}/day potential</Text>
            </View>
            <View style={styles.quickDeployButton}>
              <Text style={styles.quickDeployButtonText}>Deploy Now →</Text>
            </View>
          </LinearGradient>
        </TouchableOpacity>
      )}

      {/* Mutants Section (if any) */}
      {mutants.length > 0 && (
        <View style={styles.mutantsSection}>
          <Text style={styles.mutantsTitle}>🧬 Mutant Super-Skills</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {mutants.map((mutant, idx) => (
              <View key={idx} style={styles.mutantCard}>
                <LinearGradient
                  colors={['rgba(139, 92, 246, 0.3)', 'rgba(124, 58, 237, 0.2)']}
                  style={styles.mutantCardGradient}
                >
                  <View style={styles.mutantBadge}>
                    <Text style={styles.mutantBadgeText}>🧬 MUTANT</Text>
                  </View>
                  <Text style={styles.mutantName} numberOfLines={2}>{mutant.name}</Text>
                  <View style={styles.mutantStats}>
                    <Text style={styles.mutantRevenue}>${mutant.dailyRevenue}/day</Text>
                    <Text style={styles.mutantBoost}>{mutant.revenueMultiplier}x boost</Text>
                  </View>
                  <Text style={styles.mutantComponents}>
                    {mutant.componentNames?.length || 0} skills merged
                  </Text>
                </LinearGradient>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Neural Skills Grid */}
      <ScrollView
        style={styles.skillsGrid}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#60a5fa"
          />
        }
      >
        <View style={styles.gridHeader}>
          <Text style={styles.gridTitle}>
            🎯 {filteredSkills.length} Neural Skills
          </Text>
          <Text style={styles.gridSubtitle}>Tap to deploy • Swipe to explore</Text>
        </View>
        
        <View style={styles.gridContainer}>
          {filteredSkills.map((skill, index) => (
            <TouchableOpacity
              key={skill.id}
              style={styles.neuralCard}
              onPress={() => openSkillDetail(skill)}
              activeOpacity={0.8}
            >
              <LinearGradient
                colors={['rgba(31, 41, 55, 0.9)', 'rgba(17, 24, 39, 0.95)']}
                style={styles.neuralCardGradient}
              >
                {/* Risk Badge */}
                <View style={styles.cardBadgeRow}>
                  <LinearGradient
                    colors={getRiskGradient(skill.riskTier)}
                    style={styles.riskBadgeGradient}
                  >
                    <Text style={styles.riskBadgeText}>
                      {getRiskEmoji(skill.riskTier)} {getRiskLabel(skill.riskTier)}
                    </Text>
                  </LinearGradient>
                  <Text style={styles.sourceTag}>{skill.source.split(' ')[0]}</Text>
                </View>
                
                {/* Title */}
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {skill.title}
                </Text>
                
                {/* Description */}
                <Text style={styles.cardDesc} numberOfLines={2}>
                  {skill.description}
                </Text>
                
                {/* Footer */}
                <View style={styles.cardFooter}>
                  <Text style={styles.cardDate}>
                    {new Date(skill.huntedAt).toLocaleDateString()}
                  </Text>
                  <View style={styles.deployMiniButton}>
                    <Ionicons name="rocket-outline" size={14} color="#60a5fa" />
                    <Text style={styles.deployMiniText}>Deploy</Text>
                  </View>
                </View>
              </LinearGradient>
            </TouchableOpacity>
          ))}
        </View>
        
        <View style={styles.gridBottom} />
      </ScrollView>
    </View>
  );

  // ============ RENDER DETAIL LAYER ============
  const renderDetailLayer = () => {
    if (!selectedSkill) return null;
    
    return (
      <View style={styles.detailContainer}>
        {/* Back Button */}
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => setActiveLayer('canvas')}
        >
          <Ionicons name="arrow-back" size={24} color="#fff" />
          <Text style={styles.backText}>Back to Canvas</Text>
        </TouchableOpacity>
        
        <ScrollView 
          style={styles.detailScroll}
          showsVerticalScrollIndicator={false}
        >
          {/* Skill Header */}
          <View style={styles.detailHeader}>
            <LinearGradient
              colors={getRiskGradient(selectedSkill.riskTier)}
              style={styles.detailRiskBadge}
            >
              <Text style={styles.detailRiskText}>
                {getRiskEmoji(selectedSkill.riskTier)} {getRiskLabel(selectedSkill.riskTier)}
              </Text>
            </LinearGradient>
            <Text style={styles.detailSource}>{selectedSkill.source}</Text>
          </View>
          
          <Text style={styles.detailTitle}>{selectedSkill.title}</Text>
          <Text style={styles.detailDesc}>{selectedSkill.description}</Text>
          
          {/* Revenue Card */}
          {deployPackage?.revenue_estimate && (
            <View style={styles.revenueCard}>
              <LinearGradient
                colors={['rgba(16, 185, 129, 0.15)', 'rgba(6, 78, 59, 0.1)']}
                style={styles.revenueCardGradient}
              >
                <Text style={styles.cardSectionTitle}>💰 Revenue Potential</Text>
                <View style={styles.revenueRow}>
                  <View style={styles.revenueItem}>
                    <Text style={styles.revenueValue}>${deployPackage.revenue_estimate.daily_avg}</Text>
                    <Text style={styles.revenueLabel}>Per Day</Text>
                  </View>
                  <View style={styles.revenueItem}>
                    <Text style={styles.revenueValue}>${deployPackage.revenue_estimate.monthly_estimate}</Text>
                    <Text style={styles.revenueLabel}>Per Month</Text>
                  </View>
                  <View style={styles.revenueItem}>
                    <Text style={styles.revenueCat}>{deployPackage.revenue_estimate.category}</Text>
                    <Text style={styles.revenueLabel}>Category</Text>
                  </View>
                </View>
              </LinearGradient>
            </View>
          )}
          
          {/* Research Section */}
          {researchData && (
            <View style={styles.researchCard}>
              <Text style={styles.cardSectionTitle}>
                🔬 Research ({researchData.total_research_items} items)
              </Text>
              
              {researchData.github_forks.length > 0 && (
                <View style={styles.researchSection}>
                  <Text style={styles.researchSubtitle}>📁 GitHub Forks</Text>
                  {researchData.github_forks.slice(0, 3).map((fork: any, idx: number) => (
                    <TouchableOpacity
                      key={idx}
                      style={styles.researchItem}
                      onPress={() => openURL(fork.url)}
                    >
                      <Text style={styles.researchItemTitle}>{fork.name}</Text>
                      <Text style={styles.researchItemMeta}>⭐ {fork.stars}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              
              {researchData.upgrade && (
                <View style={styles.upgradeSection}>
                  <Text style={styles.researchSubtitle}>🧬 EvoSkill {researchData.upgrade.version}</Text>
                  <Text style={styles.upgradeDesc}>{researchData.upgrade.upgraded_description}</Text>
                  <View style={styles.upgradeMeta}>
                    <Text style={styles.upgradeMetaItem}>Grey: {researchData.upgrade.grey_potential}</Text>
                    <Text style={styles.upgradeMetaItem}>Money: {researchData.upgrade.money_potential}</Text>
                  </View>
                </View>
              )}
            </View>
          )}
          
          {/* Perplexity Export */}
          {deployPackage?.perplexity_json && (
            <View style={styles.exportCard}>
              <Text style={styles.cardSectionTitle}>📋 Perplexity Collection</Text>
              <View style={styles.codeBlock}>
                <Text style={styles.codeText}>
                  {JSON.stringify(deployPackage.perplexity_json, null, 2).substring(0, 500)}...
                </Text>
              </View>
              <TouchableOpacity
                style={styles.copyButton}
                onPress={() => copyToClipboard(
                  JSON.stringify(deployPackage.perplexity_json, null, 2),
                  'perplexity'
                )}
              >
                <LinearGradient
                  colors={['#1e3a8a', '#1e40af']}
                  style={styles.copyButtonGradient}
                >
                  <Ionicons 
                    name={copiedText === 'perplexity' ? 'checkmark' : 'copy-outline'} 
                    size={18} 
                    color="#60a5fa" 
                  />
                  <Text style={styles.copyButtonText}>
                    {copiedText === 'perplexity' ? '✓ Copied!' : 'Copy Full JSON'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}
          
          {/* Claude Prompt */}
          {deployPackage?.perplexity_json?.claude_prompt && (
            <View style={styles.exportCard}>
              <Text style={styles.cardSectionTitle}>🤖 Claude Code Prompt</Text>
              <View style={styles.codeBlock}>
                <Text style={styles.codeText}>
                  {deployPackage.perplexity_json.claude_prompt.substring(0, 300)}...
                </Text>
              </View>
              <TouchableOpacity
                style={styles.copyButton}
                onPress={() => copyToClipboard(
                  deployPackage.perplexity_json.claude_prompt,
                  'claude'
                )}
              >
                <LinearGradient
                  colors={['#1e3a8a', '#1e40af']}
                  style={styles.copyButtonGradient}
                >
                  <Ionicons 
                    name={copiedText === 'claude' ? 'checkmark' : 'copy-outline'} 
                    size={18} 
                    color="#60a5fa" 
                  />
                  <Text style={styles.copyButtonText}>
                    {copiedText === 'claude' ? '✓ Copied!' : 'Copy Claude Prompt'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}
          
          {/* Deploy Button */}
          <TouchableOpacity
            style={styles.deployButton}
            onPress={() => {
              if (deployPackage) {
                copyToClipboard(JSON.stringify(deployPackage, null, 2), 'fullDeploy');
              }
            }}
          >
            <LinearGradient
              colors={['#10b981', '#059669']}
              style={styles.deployButtonGradient}
            >
              <Ionicons name="rocket" size={22} color="#fff" />
              <Text style={styles.deployButtonText}>
                {copiedText === 'fullDeploy' ? '✓ Deploy Package Copied!' : 'Copy Full Deploy Package'}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
          
          {/* Open URL */}
          <TouchableOpacity
            style={styles.openUrlButton}
            onPress={() => openURL(selectedSkill.url)}
          >
            <Ionicons name="open-outline" size={20} color="#60a5fa" />
            <Text style={styles.openUrlText}>Open Source URL</Text>
          </TouchableOpacity>
          
          <View style={styles.detailBottom} />
        </ScrollView>
      </View>
    );
  };

  // ============ MAIN RENDER ============
  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <LinearGradient
          colors={['#0f172a', '#1e293b']}
          style={styles.loadingGradient}
        >
          <ActivityIndicator size="large" color="#60a5fa" />
          <Text style={styles.loadingText}>🧠 Initializing Neural Core...</Text>
        </LinearGradient>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0f172a" />
      
      <LinearGradient
        colors={['#0f172a', '#1e293b', '#0f172a']}
        style={styles.backgroundGradient}
      >
        {activeLayer === 'canvas' && renderNeuralCanvas()}
        {activeLayer === 'detail' && renderDetailLayer()}
      </LinearGradient>
    </View>
  );
}

// ============ STYLES ============
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  backgroundGradient: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
  },
  loadingGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#fff',
    fontSize: 18,
    marginTop: 16,
    fontWeight: '600',
  },
  
  // Canvas
  canvasContainer: {
    flex: 1,
    paddingTop: 50,
  },
  
  // Hero Header
  heroHeader: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 20,
    overflow: 'hidden',
  },
  heroGradient: {
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  heroTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  heroLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
  },
  versionBadge: {
    backgroundColor: '#10b981',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  versionText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  revenueChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981',
  },
  revenueChipText: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '700',
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 14,
  },
  
  // Revenue Panel
  revenuePanel: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 16,
    overflow: 'hidden',
  },
  revenuePanelGradient: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  revenueBigNumbers: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 16,
  },
  revenueNumberItem: {
    alignItems: 'center',
  },
  revenueNumberBig: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#10b981',
  },
  revenueNumberLabel: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
    marginTop: 4,
  },
  revenueNumberDivider: {
    width: 1,
    backgroundColor: 'rgba(16, 185, 129, 0.3)',
  },
  revenueTiers: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  revenueTierItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tierIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  tierLabel: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
  },
  tierValue: {
    color: '#10b981',
    fontSize: 12,
    fontWeight: '700',
  },
  
  // Hunt
  huntContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 12,
    gap: 10,
  },
  huntInputWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(31, 41, 55, 0.8)',
    borderRadius: 14,
    paddingHorizontal: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  huntInput: {
    flex: 1,
    height: 50,
    color: '#fff',
    fontSize: 15,
  },
  huntButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  huntButtonActive: {
    opacity: 0.7,
  },
  huntButtonGradient: {
    paddingHorizontal: 24,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  huntButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  
  // Categories
  categoryScroll: {
    maxHeight: 44,
    marginBottom: 12,
    paddingLeft: 16,
  },
  categoryContainer: {
    gap: 8,
    paddingRight: 32,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    minWidth: 80,
  },
  categoryPillActive: {
    borderColor: 'rgba(255,255,255,0.3)',
  },
  categoryText: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 13,
    fontWeight: '600',
  },
  categoryTextActive: {
    color: '#fff',
  },
  
  // Hunting Banner
  huntingBanner: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 12,
    overflow: 'hidden',
  },
  huntingBannerGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  huntingDotLive: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10b981',
  },
  huntingText: {
    color: '#10b981',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  
  // Skills Grid
  skillsGrid: {
    flex: 1,
    paddingHorizontal: 16,
  },
  gridHeader: {
    marginBottom: 16,
  },
  gridTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  gridSubtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.5)',
    marginTop: 4,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  gridBottom: {
    height: 40,
  },
  
  // Quick Deploy Banner (Beginner UX)
  quickDeployBanner: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 16,
    overflow: 'hidden',
  },
  quickDeployGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  quickDeployLeft: {
    flex: 1,
  },
  quickDeployTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#10b981',
    marginBottom: 4,
  },
  quickDeploySkill: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 2,
  },
  quickDeployRevenue: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.6)',
  },
  quickDeployButton: {
    backgroundColor: '#10b981',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  quickDeployButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  
  // Live Earnings Banner (Iteration 8)
  liveEarningsBanner: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 12,
    overflow: 'hidden',
  },
  liveEarningsGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    gap: 10,
  },
  liveIndicator: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#ef4444',
  },
  liveEarningsInfo: {
    flex: 1,
  },
  liveEarningsLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ef4444',
  },
  liveEarningsValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#fff',
  },
  liveEarningsRate: {
    alignItems: 'flex-end',
  },
  liveRateValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#10b981',
  },
  liveRateLabel: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.5)',
  },
  
  // Mutants Section
  mutantsSection: {
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  mutantsTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#a78bfa',
    marginBottom: 12,
  },
  mutantCard: {
    width: 200,
    marginRight: 12,
    borderRadius: 16,
    overflow: 'hidden',
  },
  mutantCardGradient: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.3)',
    minHeight: 140,
  },
  mutantBadge: {
    backgroundColor: 'rgba(139, 92, 246, 0.4)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  mutantBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  mutantName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 8,
    lineHeight: 18,
  },
  mutantStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  mutantRevenue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#10b981',
  },
  mutantBoost: {
    fontSize: 12,
    color: '#a78bfa',
    fontWeight: '600',
  },
  mutantComponents: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.5)',
  },
  
  // Neural Card
  neuralCard: {
    width: SCREEN_WIDTH > 500 ? (SCREEN_WIDTH - 44) / 2 : SCREEN_WIDTH - 32,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 12,
  },
  neuralCardGradient: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    minHeight: 180,
  },
  cardBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  riskBadgeGradient: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  riskBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  sourceTag: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 10,
    fontWeight: '600',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 6,
    lineHeight: 18,
  },
  cardDesc: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.6)',
    lineHeight: 16,
    marginBottom: 12,
    flex: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 'auto',
  },
  cardDate: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.4)',
  },
  deployMiniButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(96, 165, 250, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  deployMiniText: {
    fontSize: 11,
    color: '#60a5fa',
    fontWeight: '600',
  },
  
  // Detail Layer
  detailContainer: {
    flex: 1,
    paddingTop: 50,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  backText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  detailScroll: {
    flex: 1,
    paddingHorizontal: 16,
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  detailRiskBadge: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  detailRiskText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  detailSource: {
    color: '#60a5fa',
    fontSize: 14,
    fontWeight: '600',
  },
  detailTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 12,
    lineHeight: 30,
  },
  detailDesc: {
    fontSize: 15,
    color: 'rgba(255,255,255,0.7)',
    lineHeight: 22,
    marginBottom: 20,
  },
  detailBottom: {
    height: 40,
  },
  
  // Revenue Card
  revenueCard: {
    marginBottom: 16,
    borderRadius: 16,
    overflow: 'hidden',
  },
  revenueCardGradient: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  cardSectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
  },
  revenueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  revenueItem: {
    alignItems: 'center',
  },
  revenueValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#10b981',
  },
  revenueLabel: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
    marginTop: 4,
  },
  revenueCat: {
    fontSize: 14,
    fontWeight: '600',
    color: '#60a5fa',
  },
  
  // Research Card
  researchCard: {
    backgroundColor: 'rgba(31, 41, 55, 0.6)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  researchSection: {
    marginBottom: 16,
  },
  researchSubtitle: {
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 8,
  },
  researchItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.2)',
    padding: 10,
    borderRadius: 8,
    marginBottom: 6,
  },
  researchItemTitle: {
    fontSize: 13,
    color: '#fff',
    flex: 1,
  },
  researchItemMeta: {
    fontSize: 12,
    color: '#fbbf24',
    marginLeft: 10,
  },
  upgradeSection: {
    backgroundColor: 'rgba(139, 92, 246, 0.1)',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.2)',
  },
  upgradeDesc: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
    lineHeight: 18,
    marginBottom: 8,
  },
  upgradeMeta: {
    flexDirection: 'row',
    gap: 16,
  },
  upgradeMetaItem: {
    fontSize: 12,
    color: '#a78bfa',
    fontWeight: '600',
  },
  
  // Export Card
  exportCard: {
    backgroundColor: 'rgba(31, 41, 55, 0.6)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  codeBlock: {
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    maxHeight: 150,
    overflow: 'hidden',
  },
  codeText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 11,
    color: 'rgba(255,255,255,0.6)',
    lineHeight: 16,
  },
  copyButton: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  copyButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    gap: 8,
  },
  copyButtonText: {
    color: '#60a5fa',
    fontSize: 14,
    fontWeight: '600',
  },
  
  // Deploy Button
  deployButton: {
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 12,
  },
  deployButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 10,
  },
  deployButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  
  // Open URL
  openUrlButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(96, 165, 250, 0.15)',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.2)',
  },
  openUrlText: {
    color: '#60a5fa',
    fontSize: 15,
    fontWeight: '600',
  },
});
