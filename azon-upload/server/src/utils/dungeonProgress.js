import crypto from 'crypto';
import { queryAll, queryOne, run } from '../db.js';

export function computeNodeStatuses(nodes, edges, userProgressRows) {
  const progressByNode = new Map();
  for (const row of userProgressRows) {
    progressByNode.set(row.node_id, row);
  }

  const incomingMap = new Map();
  for (const node of nodes) {
    incomingMap.set(node.id, []);
  }
  for (const edge of edges) {
    if (incomingMap.has(edge.toId) && edge.fromId !== edge.toId) {
      incomingMap.get(edge.toId).push(edge.fromId);
    }
  }

  const completedSet = new Set();
  for (const row of userProgressRows) {
    if (row.status === 'completed') {
      completedSet.add(row.node_id);
    }
  }

  const result = {};
  for (const node of nodes) {
    const prog = progressByNode.get(node.id);
    const prereqs = incomingMap.get(node.id) || [];
    const isCompleted = completedSet.has(node.id);
    const prereqsMet = prereqs.length === 0 || prereqs.every((fromId) => completedSet.has(fromId));

    let status = 'locked';
    if (isCompleted) status = 'completed';
    else if (prereqsMet) status = 'unlocked';

    result[node.id] = {
      status,
      isCompleted,
      isUnlocked: status !== 'locked',
      bestScore: prog ? Number(prog.best_score || 0) : 0,
      bestAccuracy: prog ? Number(prog.best_accuracy || 0) : 0,
      completedAt: prog?.completed_at || null,
      prerequisiteIds: prereqs,
    };
  }

  return result;
}

export function getDungeonProgressSummary(userId, dungeonRow) {
  let nodes = [];
  let edges = [];
  try {
    nodes = JSON.parse(dungeonRow.nodes_json || '[]');
  } catch {
    nodes = [];
  }
  try {
    edges = JSON.parse(dungeonRow.edges_json || '[]');
  } catch {
    edges = [];
  }

  const progressRows = queryAll(
    'SELECT * FROM user_floor_progress WHERE user_id = ? AND dungeon_id = ?',
    [userId, dungeonRow.id]
  );

  const nodeStatuses = computeNodeStatuses(nodes, edges, progressRows);
  const totalFloors = nodes.length;
  const completedFloors = nodes.filter((n) => nodeStatuses[n.id]?.isCompleted).length;
  const completionPct = totalFloors > 0 ? Math.round((completedFloors / totalFloors) * 100) : 0;

  return {
    nodeStatuses,
    totalFloors,
    completedFloors,
    completionPct,
  };
}

export function markFloorCompleted({ userId, dungeonId, nodeId, score, accuracy }) {
  const dungeon = queryOne('SELECT * FROM dungeons WHERE id = ?', [dungeonId]);
  if (!dungeon) return null;

  let nodes = [];
  let edges = [];
  try {
    nodes = JSON.parse(dungeon.nodes_json || '[]');
    edges = JSON.parse(dungeon.edges_json || '[]');
  } catch {
    return null;
  }

  const targetNode = nodes.find((n) => n.id === nodeId);
  if (!targetNode) return null;

  const existing = queryOne(
    'SELECT * FROM user_floor_progress WHERE user_id = ? AND dungeon_id = ? AND node_id = ?',
    [userId, dungeonId, nodeId]
  );

  const now = new Date().toISOString();
  const isNewCompletion = !existing || existing.status !== 'completed';

  if (existing) {
    run(
      `UPDATE user_floor_progress
       SET status = 'completed',
           best_score = MAX(best_score, ?),
           best_accuracy = MAX(best_accuracy, ?),
           completed_at = COALESCE(completed_at, ?)
       WHERE id = ?`,
      [Math.round(score), Math.round(accuracy), now, existing.id]
    );
  } else {
    run(
      `INSERT INTO user_floor_progress (id, user_id, dungeon_id, node_id, status, best_score, best_accuracy, completed_at)
       VALUES (?, ?, ?, ?, 'completed', ?, ?, ?)`,
      [crypto.randomUUID(), userId, dungeonId, nodeId, Math.round(score), Math.round(accuracy), now]
    );
  }

  if (isNewCompletion) {
    run('UPDATE users SET floors_completed = floors_completed + 1 WHERE id = ?', [userId]);
  }

  // Determine newly unlocked floors connected from this node
  const summary = getDungeonProgressSummary(userId, dungeon);
  const newlyUnlocked = nodes
    .filter((n) => {
      const hasEdge = edges.some((e) => e.fromId === nodeId && e.toId === n.id);
      return hasEdge && summary.nodeStatuses[n.id]?.isUnlocked && !summary.nodeStatuses[n.id]?.isCompleted;
    })
    .map((n) => ({ id: n.id, label: n.label }));

  return {
    floorRewardPoints: Number(targetNode.rewardPoints || 0),
    isNewCompletion,
    newlyUnlocked,
    completionPct: summary.completionPct,
    completedFloors: summary.completedFloors,
    totalFloors: summary.totalFloors,
  };
}
